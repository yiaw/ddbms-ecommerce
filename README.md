<p align="center"><img src="assets/logo.svg" alt="DDBMS E-Commerce logo" width="96"></p>

# DDBMS E-Commerce

A distributed-database e-commerce web app with sharding, replication, and Saga checkout, built for an Indonesian university DDBMS course.

![License: MIT](https://img.shields.io/badge/license-MIT-2A9D8F?style=flat-square) ![Node.js](https://img.shields.io/badge/Node.js-16324F?style=flat-square) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-2A9D8F?style=flat-square) ![Docker Compose](https://img.shields.io/badge/Docker_Compose-EA580C?style=flat-square)

Built as a Distributed Database Management System (DDBMS) course project in Indonesia. The application, seed data, and benchmark protocol were designed to demonstrate distributed data behavior end to end, not to run a real store.

Stack: Node.js, Fastify, PostgreSQL, Docker Compose, autocannon.

## Features

- `customers`, `orders`, `order_items`, and `payments` sharded by `customer_id`; `inventory` sharded by `product_id`.
- The `products` catalog fully replicated to every shard as reference data.
- Routing through 12 virtual buckets, with single-shard queries, scatter-gather reads, and cross-shard aggregation.
- Checkout as a Saga orchestration with compensation and idempotency keys.
- 1, 2, and 3 shard configurations with a fixed total database resource budget (1.5 CPU, 1536 MB split across active shards).
- Browser demo page, seed data, smoke test, routing unit tests, node-failure exercise, and an autocannon benchmark protocol.

## Usage

Run the 3 shard configuration:

```bash
docker compose -f docker-compose.3.yml up --build -d
docker compose -f docker-compose.3.yml exec app npm run seed
curl http://localhost:3000/health
curl http://localhost:3000/shards/stats
curl http://localhost:3000/customers/7
curl "http://localhost:3000/customers?limit=5"
curl "http://localhost:3000/products?limit=5"
curl http://localhost:3000/stats/revenue
npm run smoke
docker compose -f docker-compose.3.yml down
```

Add `-v` to the last command to also delete the data volumes. The 1 and 2 shard variants use `docker-compose.1.yml` and `docker-compose.2.yml` the same way. The web demo is at `http://localhost:3000/` once the containers are up: shard statistics, single-shard query, scatter-gather, replicas, aggregation, and Saga checkout can all be tried from the browser.

Unit tests:

```bash
npm test
```

## How it works

One application container routes each request by virtual bucket to the owning PostgreSQL shard. Catalog writes replicate to all shards. Checkout runs as a Saga across shards: if payment fails, compensating steps roll the order back, and the idempotency key makes retries safe. Details live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), the staged build process in [docs/PROCESS.md](docs/PROCESS.md), and the benchmark protocol in [docs/BENCHMARK.md](docs/BENCHMARK.md).

### Endpoints

| Method | Endpoint | Pattern |
|---|---|---|
| GET | `/health` | Application and shard status |
| GET | `/shards/stats` | Row counts per shard |
| GET | `/customers/:id` | Single-shard query |
| GET | `/customers?limit=100&offset=0` | Scatter-gather |
| GET | `/customers?allow_partial=true` | Explicit partial scatter-gather |
| GET | `/products?limit=100&offset=0` | Read catalog replica |
| POST | `/products` | Write catalog, replicate to all shards |
| GET | `/stats/revenue` | Cross-shard aggregation |
| POST | `/checkout` | Cross-shard Saga |
| GET | `/saga/:id?customer_id=7` | Saga status |

Successful checkout:

```bash
curl -X POST http://localhost:3000/checkout \
  -H 'content-type: application/json' \
  -d '{"customer_id":7,"product_id":11,"quantity":1,"idempotency_key":"demo-1"}'
```

Failed payment with compensation: add `"payment_should_fail":true` and a fresh idempotency key.

### Benchmark

```bash
npx autocannon -c 20 -d 15 http://localhost:3000/customers/7
npx autocannon -c 20 -d 15 http://localhost:3000/customers
npx autocannon -c 20 -d 15 http://localhost:3000/products
```

Run against the 1, 2, and 3 shard configurations and record requests per second, mean latency, p99, errors, timeouts, and non-2xx responses. Full protocol in [docs/BENCHMARK.md](docs/BENCHMARK.md).

### Verified results

- 3 shard seed: 3000 customers, 300 products, 6000 orders. Customer distribution 993 / 1002 / 1005; products 300 on every shard.
- Cross-shard revenue: 367696000 cents over 6000 orders, mean 61282.67 cents.
- Cross-shard Saga checkout, failed-payment compensation, and idempotency verified.
- Shard-1 outage and recovery verified (`docker compose -f docker-compose.3.yml stop shard-1`, then check `/health`, `/customers`, and `?allow_partial=true`).
- Median benchmark req/sec for 1/2/3 shards: `/customers/7` 986.40 / 422.20 / 944.14; `/customers` 406.67 / 263.00 / 217.80; `/products` 398.14 / 433.34 / 431.67. Variance notes in [docs/BENCHMARK.md](docs/BENCHMARK.md).

## Limitations

This is a course and demo application, not a production store. Seed data is fictional, and there is no user authentication, real payment processing, or public-internet security hardening.

## License

MIT. See [LICENSE](LICENSE).
