const base = process.env.BASE_URL || 'http://localhost:3000';

async function check(path, options) {
  const response = await fetch(`${base}${path}`, options);
  const body = await response.json();
  console.log(path, response.status, JSON.stringify(body).slice(0, 500));
  return { response, body };
}

await check('/health');
await check('/shards/stats');
await check('/customers/7');
await check('/customers?limit=5');
await check('/products?limit=5');
await check('/stats/revenue');
await check('/checkout', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    customer_id: 7,
    product_id: 11,
    quantity: 1,
    idempotency_key: `smoke-${Date.now()}`,
  }),
});
await check('/checkout', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    customer_id: 7,
    product_id: 11,
    quantity: 1,
    payment_should_fail: true,
    idempotency_key: `smoke-fail-${Date.now()}`,
  }),
});
