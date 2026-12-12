import { randomUUID } from 'node:crypto';
import { initSchema, pools, shardCount } from '../src/db.js';
import { shardFor } from '../src/routing.js';

const customerTotal = Number(process.env.SEED_CUSTOMERS || 3000);
const productTotal = Number(process.env.SEED_PRODUCTS || 300);
const orderTotal = Number(process.env.SEED_ORDERS || 6000);
const regions = ['Jawa Barat', 'Jawa Tengah', 'Jawa Timur', 'Banten', 'DKI Jakarta'];
const categories = ['Elektronik', 'Fashion', 'Rumah Tangga', 'Olahraga', 'Kecantikan'];

await initSchema();
for (const pool of pools) {
  await pool.query(`
    TRUNCATE idempotency_keys, saga_transactions, payments, order_items,
             orders, inventory, products, customers
    RESTART IDENTITY CASCADE
  `);
}

for (let id = 1; id <= customerTotal; id += 1) {
  const shard = shardFor('customer', id, shardCount);
  await pools[shard].query(
    'INSERT INTO customers (id, name, email, region) VALUES ($1, $2, $3, $4)',
    [id, `Customer ${id}`, `customer${id}@example.test`, regions[id % regions.length]],
  );
}

for (let id = 1; id <= productTotal; id += 1) {
  const priceCents = 10000 + ((id * 137) % 90000);
  for (const pool of pools) {
    await pool.query(
      'INSERT INTO products (id, name, category, price_cents) VALUES ($1, $2, $3, $4)',
      [id, `Product ${id}`, categories[id % categories.length], priceCents],
    );
  }
  const shard = shardFor('product', id, shardCount);
  await pools[shard].query(
    'INSERT INTO inventory (product_id, stock, reserved) VALUES ($1, $2, 0)',
    [id, 1000],
  );
}

for (let i = 1; i <= orderTotal; i += 1) {
  const customerId = ((i * 37) % customerTotal) + 1;
  const productId = ((i * 53) % productTotal) + 1;
  const quantity = (i % 3) + 1;
  const unitPrice = 10000 + ((productId * 137) % 90000);
  const total = unitPrice * quantity;
  const shard = shardFor('customer', customerId, shardCount);
  const orderId = randomUUID();
  await pools[shard].query(
    `INSERT INTO orders (id, customer_id, product_id, quantity, total_cents, status, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', $6)`,
    [orderId, customerId, productId, quantity, total, `seed-order-${i}`],
  );
  await pools[shard].query(
    `INSERT INTO order_items (id, order_id, customer_id, product_id, quantity, unit_price_cents)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [randomUUID(), orderId, customerId, productId, quantity, unitPrice],
  );
  await pools[shard].query(
    `INSERT INTO payments (id, order_id, customer_id, amount_cents, status, idempotency_key)
     VALUES ($1, $2, $3, $4, 'AUTHORIZED', $5)`,
    [randomUUID(), orderId, customerId, total, `seed-payment-${i}`],
  );
}

console.log(JSON.stringify({ shard_count: shardCount, customers: customerTotal, products: productTotal, orders: orderTotal }));
await Promise.all(pools.map((pool) => pool.end()));
