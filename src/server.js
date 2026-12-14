import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { initSchema, pools, shardCount, shardHealth } from './db.js';
import { bucketFor, combineRevenue, mergePage, shardFor } from './routing.js';
import { uiHtml } from './ui.js';

const app = Fastify({ logger: process.env.LOG_LEVEL !== 'silent' });
const port = Number(process.env.PORT || 3000);

function pageParams(query) {
  const limit = Math.min(Math.max(Number(query.limit || 100), 1), 1000);
  const offset = Math.max(Number(query.offset || 0), 0);
  return { limit, offset };
}

function shardError(reply, error, shard) {
  return reply.code(503).send({
    error: 'shard_unavailable',
    shard,
    message: error.message,
  });
}

app.get('/', async (_request, reply) => reply.type('text/html').send(uiHtml));

app.get('/health', async () => ({
  status: 'ok',
  shard_count: shardCount,
  shards: await shardHealth(),
}));

app.get('/shards/stats', async (_request, reply) => {
  try {
    const shards = await Promise.all(
      pools.map(async (pool, shard) => {
        const result = await pool.query(`
          SELECT
            (SELECT count(*)::int FROM customers) AS customers,
            (SELECT count(*)::int FROM products) AS products,
            (SELECT count(*)::int FROM inventory) AS inventory,
            (SELECT count(*)::int FROM orders) AS orders,
            (SELECT count(*)::int FROM payments) AS payments
        `);
        return { shard, ...result.rows[0] };
      }),
    );
    return { shard_count: shardCount, shards };
  } catch (error) {
    return shardError(reply, error);
  }
});

app.get('/customers/:id', async (request, reply) => {
  const id = Number(request.params.id);
  const shard = shardFor('customer', id, shardCount);
  try {
    const result = await pools[shard].query('SELECT * FROM customers WHERE id = $1', [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: 'customer_not_found', id, shard });
    return { ...result.rows[0], shard, bucket: bucketFor('customer', id) };
  } catch (error) {
    return shardError(reply, error, shard);
  }
});

app.get('/customers', async (request, reply) => {
  const { limit, offset } = pageParams(request.query);
  const allowPartial = request.query.allow_partial === 'true';
  const settled = await Promise.allSettled(
    pools.map(async (pool, shard) => {
      const result = await pool.query(
        `SELECT c.*, (SELECT count(*)::int FROM customers) AS total_count
         FROM customers c ORDER BY c.id LIMIT $1`,
        [offset + limit],
      );
      const total = result.rows[0]?.total_count || 0;
      const rows = result.rows.map(({ total_count, ...row }) => row);
      return { shard, rows, total };
    }),
  );

  const failed = settled
    .map((result, shard) => ({ result, shard }))
    .filter(({ result }) => result.status === 'rejected');
  if (failed.length > 0 && !allowPartial) {
    return reply.code(503).send({
      error: 'scatter_gather_incomplete',
      failed_shards: failed.map(({ shard }) => shard),
      message: failed[0].result.reason.message,
    });
  }

  const ok = settled.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  return {
    data: mergePage(ok.map((part) => part.rows), limit, offset),
    limit,
    offset,
    total: ok.reduce((sum, part) => sum + part.total, 0),
    partial: failed.length > 0,
    failed_shards: failed.map(({ shard }) => shard),
    failed_details: failed.map(({ result, shard }) => ({ shard, error: result.reason.message })),
    queried_shards: ok.map((part) => part.shard),
  };
});

app.get('/products', async (request, reply) => {
  const { limit, offset } = pageParams(request.query);
  let lastError;
  for (let shard = 0; shard < pools.length; shard += 1) {
    try {
      const result = await pools[shard].query(
        `SELECT p.*, (SELECT count(*)::int FROM products) AS total_count
         FROM products p ORDER BY p.id LIMIT $1 OFFSET $2`,
        [limit, offset],
      );
      return {
        data: result.rows.map(({ total_count, ...row }) => row),
        limit,
        offset,
        total: result.rows[0]?.total_count || 0,
        replica_shard: shard,
        stale_possible: shard !== 0,
      };
    } catch (error) {
      lastError = error;
    }
  }
  return shardError(reply, lastError || new Error('no product replica available'));
});

app.post('/products', async (request, reply) => {
  const { id, name, category, price_cents: priceCents } = request.body || {};
  if (!id || !name || !category || priceCents === undefined) {
    return reply.code(400).send({ error: 'id, name, category, price_cents wajib diisi' });
  }

  const written = [];
  try {
    for (let shard = 0; shard < pools.length; shard += 1) {
      await pools[shard].query(
        `INSERT INTO products (id, name, category, price_cents, updated_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (id) DO UPDATE
         SET name = EXCLUDED.name, category = EXCLUDED.category,
             price_cents = EXCLUDED.price_cents, updated_at = now()`,
        [id, name, category, priceCents],
      );
      written.push(shard);
    }
    return reply.code(201).send({ id, replicated_to: written, primary_shard: 0 });
  } catch (error) {
    return reply.code(503).send({
      error: 'product_replication_incomplete',
      written_shards: written,
      message: error.message,
    });
  }
});

app.get('/stats/revenue', async (request, reply) => {
  const allowPartial = request.query.allow_partial === 'true';
  const settled = await Promise.allSettled(
    pools.map(async (pool, shard) => {
      const result = await pool.query(`
        SELECT coalesce(sum(total_cents), 0)::bigint AS total_cents,
               count(*)::int AS order_count
        FROM orders
        WHERE status = 'CONFIRMED'
      `);
      return { shard, ...result.rows[0] };
    }),
  );
  const failed = settled
    .map((result, shard) => ({ result, shard }))
    .filter(({ result }) => result.status === 'rejected');
  if (failed.length > 0 && !allowPartial) {
    return reply.code(503).send({
      error: 'aggregation_incomplete',
      failed_shards: failed.map(({ shard }) => shard),
      message: failed[0].result.reason.message,
    });
  }
  const parts = settled.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  return {
    ...combineRevenue(parts),
    partial: failed.length > 0,
    failed_shards: failed.map(({ shard }) => shard),
    failed_details: failed.map(({ result, shard }) => ({ shard, error: result.reason.message })),
    per_shard: parts,
  };
});

async function updateSaga(pool, sagaId, state, step, error = null) {
  await pool.query(
    'UPDATE saga_transactions SET state = $2, step = $3, error = $4, updated_at = now() WHERE id = $1',
    [sagaId, state, step, error],
  );
}

app.post('/checkout', async (request, reply) => {
  const {
    customer_id: customerId,
    product_id: productId,
    quantity = 1,
    payment_should_fail: paymentShouldFail = false,
    idempotency_key: idempotencyKey = randomUUID(),
  } = request.body || {};

  if (!customerId || !productId || Number(quantity) <= 0) {
    return reply.code(400).send({ error: 'customer_id, product_id, quantity > 0 wajib diisi' });
  }

  const orderShard = shardFor('customer', customerId, shardCount);
  const inventoryShard = shardFor('product', productId, shardCount);
  const orderPool = pools[orderShard];
  const inventoryPool = pools[inventoryShard];

  let product;
  try {
    const existing = await orderPool.query(
      'SELECT response FROM idempotency_keys WHERE key = $1',
      [idempotencyKey],
    );
    if (existing.rowCount > 0) return existing.rows[0].response;

    const productResult = await orderPool.query('SELECT * FROM products WHERE id = $1', [productId]);
    if (productResult.rowCount === 0) return reply.code(404).send({ error: 'product_not_found', product_id: productId });
    product = productResult.rows[0];
  } catch (error) {
    return reply.code(503).send({
      error: 'shard_unavailable',
      shard: orderShard,
      order_shard: orderShard,
      inventory_shard: inventoryShard,
      cross_shard: orderShard !== inventoryShard,
      message: error.message,
    });
  }
  const totalCents = Number(product.price_cents) * Number(quantity);
  const orderId = randomUUID();
  const sagaId = randomUUID();
  const paymentId = randomUUID();
  let reserved = false;

  try {
    await orderPool.query(
      `INSERT INTO orders (id, customer_id, product_id, quantity, total_cents, status, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, 'PENDING', $6)`,
      [orderId, customerId, productId, quantity, totalCents, idempotencyKey],
    );
    await orderPool.query(
      `INSERT INTO order_items (id, order_id, customer_id, product_id, quantity, unit_price_cents)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), orderId, customerId, productId, quantity, product.price_cents],
    );
    await orderPool.query(
      `INSERT INTO saga_transactions (id, order_id, customer_id, product_id, state, step)
       VALUES ($1, $2, $3, $4, 'RUNNING', 'ORDER_CREATED')`,
      [sagaId, orderId, customerId, productId],
    );

    const reserve = await inventoryPool.query(
      `UPDATE inventory
       SET stock = stock - $2, reserved = reserved + $2
       WHERE product_id = $1 AND stock >= $2
       RETURNING product_id, stock, reserved`,
      [productId, quantity],
    );
    if (reserve.rowCount === 0) throw new Error('insufficient_stock');
    reserved = true;
    await updateSaga(orderPool, sagaId, 'RUNNING', 'INVENTORY_RESERVED');

    if (paymentShouldFail) throw new Error('payment_declined');
    await orderPool.query(
      `INSERT INTO payments (id, order_id, customer_id, amount_cents, status, idempotency_key)
       VALUES ($1, $2, $3, $4, 'AUTHORIZED', $5)`,
      [paymentId, orderId, customerId, totalCents, `${idempotencyKey}:payment`],
    );
    await updateSaga(orderPool, sagaId, 'RUNNING', 'PAYMENT_AUTHORIZED');

    await inventoryPool.query(
      'UPDATE inventory SET reserved = reserved - $2 WHERE product_id = $1 AND reserved >= $2',
      [productId, quantity],
    );
    reserved = false;
    await orderPool.query("UPDATE orders SET status = 'CONFIRMED' WHERE id = $1", [orderId]);
    await updateSaga(orderPool, sagaId, 'COMPLETED', 'ORDER_CONFIRMED');

    const response = {
      order_id: orderId,
      saga_id: sagaId,
      status: 'CONFIRMED',
      customer_id: customerId,
      product_id: productId,
      quantity,
      total_cents: totalCents,
      order_shard: orderShard,
      inventory_shard: inventoryShard,
      cross_shard: orderShard !== inventoryShard,
    };
    await orderPool.query(
      `INSERT INTO idempotency_keys (key, operation, resource_id, response)
       VALUES ($1, 'checkout', $2, $3) ON CONFLICT (key) DO NOTHING`,
      [idempotencyKey, orderId, JSON.stringify(response)],
    );
    return reply.code(201).send(response);
  } catch (error) {
    let compensated = false;
    if (reserved) {
      try {
        await inventoryPool.query(
          'UPDATE inventory SET stock = stock + $2, reserved = reserved - $2 WHERE product_id = $1',
          [productId, quantity],
        );
        compensated = true;
      } catch {
        compensated = false;
      }
    }
    await orderPool.query("UPDATE payments SET status = 'VOIDED' WHERE order_id = $1", [orderId]).catch(() => {});
    await orderPool.query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [orderId]).catch(() => {});
    const sagaState = reserved && !compensated ? 'COMPENSATION_FAILED' : 'COMPENSATED';
    await updateSaga(orderPool, sagaId, sagaState, 'COMPENSATION_DONE', error.message).catch(() => {});
    const response = {
      order_id: orderId,
      saga_id: sagaId,
      status: 'CANCELLED',
      error: error.message,
      order_shard: orderShard,
      inventory_shard: inventoryShard,
      cross_shard: orderShard !== inventoryShard,
      compensated,
    };
    await orderPool.query(
      `INSERT INTO idempotency_keys (key, operation, resource_id, response)
       VALUES ($1, 'checkout', $2, $3) ON CONFLICT (key) DO NOTHING`,
      [idempotencyKey, orderId, JSON.stringify(response)],
    ).catch(() => {});
    const statusCode = error.message === 'insufficient_stock' ? 409 : error.message === 'payment_declined' ? 402 : 503;
    return reply.code(statusCode).send(response);
  }
});

app.get('/saga/:id', async (request, reply) => {
  const customerId = Number(request.query.customer_id);
  if (!customerId) return reply.code(400).send({ error: 'customer_id query wajib untuk routing shard' });
  const shard = shardFor('customer', customerId, shardCount);
  const result = await pools[shard].query('SELECT * FROM saga_transactions WHERE id = $1', [request.params.id]);
  if (result.rowCount === 0) return reply.code(404).send({ error: 'saga_not_found', shard });
  return { ...result.rows[0], shard };
});

// Pekerja latar: coba ulang kompensasi Saga yang gagal (mis. shard inventory sempat mati).
// Aman diulang karena pelepasan reservasi hanya jalan bila reserved masih mencukupi.
async function retryCompensations() {
  for (const [shard, pool] of pools.entries()) {
    let rows;
    try {
      ({ rows } = await pool.query(
        `SELECT s.id, s.order_id, s.product_id, o.quantity
         FROM saga_transactions s JOIN orders o ON o.id = s.order_id
         WHERE s.state = 'COMPENSATION_FAILED' LIMIT 20`,
      ));
    } catch { continue; }
    for (const row of rows) {
      const invShard = shardFor('product', row.product_id, shardCount);
      try {
        const rel = await pools[invShard].query(
          'UPDATE inventory SET stock = stock + $2, reserved = reserved - $2 WHERE product_id = $1 AND reserved >= $2',
          [row.product_id, row.quantity],
        );
        if (rel.rowCount > 0) {
          await updateSaga(pool, row.id, 'COMPENSATED', 'COMPENSATION_RETRIED');
          app.log.info({ saga_id: row.id, shard }, 'kompensasi saga berhasil diulang');
        }
      } catch { /* shard masih mati, coba lagi siklus berikutnya */ }
    }
  }
}
setInterval(() => { retryCompensations().catch(() => {}); }, 30000).unref();

await initSchema();
await app.listen({ host: '0.0.0.0', port });
