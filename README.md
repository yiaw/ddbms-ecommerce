# DDBMS E-Commerce

Aplikasi web e-commerce berbasis database terdistribusi untuk tugas DDBMS.

Stack: Node.js, Fastify, PostgreSQL, Docker Compose, autocannon.

## Arsitektur singkat

- 1 container aplikasi di `localhost:3000`.
- 3 container PostgreSQL shard pada konfigurasi utama.
- `customers`, `orders`, `order_items`, `payments` di-shard berdasarkan `customer_id`.
- `inventory` di-shard berdasarkan `product_id`.
- `products` direplikasi penuh ke semua shard sebagai katalog referensi.
- Routing memakai 12 virtual bucket.
- Checkout memakai Saga orchestration dengan kompensasi dan idempotency key.

Halaman web demo tersedia di `http://localhost:3000/` setelah container jalan: statistik shard, query satu shard, scatter-gather, replika, agregasi, dan checkout Saga bisa dicoba dari browser.

Detail: `docs/ARCHITECTURE.md`.
Proses pengerjaan bertahap: `docs/PROCESS.md`.
Protokol benchmark: `docs/BENCHMARK.md`.

## Menjalankan 3 shard

```bash
docker compose -f docker-compose.3.yml up --build -d
docker compose -f docker-compose.3.yml exec app npm run seed
curl http://localhost:3000/health
curl http://localhost:3000/shards/stats
curl http://localhost:3000/customers/7
curl "http://localhost:3000/customers?limit=5"
curl "http://localhost:3000/products?limit=5"
curl http://localhost:3000/stats/revenue
```

Smoke test:

```bash
npm run smoke
```

Berhenti:

```bash
docker compose -f docker-compose.3.yml down
```

Hapus volume data:

```bash
docker compose -f docker-compose.3.yml down -v
```

## Konfigurasi 1 dan 2 shard

```bash
docker compose -f docker-compose.1.yml up --build -d
docker compose -f docker-compose.1.yml exec app npm run seed
```

```bash
docker compose -f docker-compose.2.yml up --build -d
docker compose -f docker-compose.2.yml exec app npm run seed
```

Total resource database dibuat tetap: 1,5 CPU dan 1536 MB dibagi ke shard aktif.

## Endpoint

| Method | Endpoint | Pola |
|---|---|---|
| GET | `/health` | Status aplikasi dan shard |
| GET | `/shards/stats` | Count data per shard |
| GET | `/customers/:id` | Query satu shard |
| GET | `/customers?limit=100&offset=0` | Scatter-gather |
| GET | `/customers?allow_partial=true` | Scatter-gather parsial eksplisit |
| GET | `/products?limit=100&offset=0` | Baca replika katalog |
| POST | `/products` | Tulis katalog dan replikasi ke semua shard |
| GET | `/stats/revenue` | Agregasi lintas shard |
| POST | `/checkout` | Saga lintas shard |
| GET | `/saga/:id?customer_id=7` | Status Saga |

Contoh checkout sukses:

```bash
curl -X POST http://localhost:3000/checkout \
  -H 'content-type: application/json' \
  -d '{"customer_id":7,"product_id":11,"quantity":1,"idempotency_key":"demo-1"}'
```

Contoh payment gagal dan kompensasi:

```bash
curl -X POST http://localhost:3000/checkout \
  -H 'content-type: application/json' \
  -d '{"customer_id":7,"product_id":11,"quantity":1,"payment_should_fail":true,"idempotency_key":"demo-fail-1"}'
```

## Benchmark resmi soal

```bash
npx autocannon -c 20 -d 15 http://localhost:3000/customers/7
npx autocannon -c 20 -d 15 http://localhost:3000/customers
npx autocannon -c 20 -d 15 http://localhost:3000/products
```

Jalankan pada konfigurasi 1, 2, dan 3 shard. Catat requests/sec, latensi rata-rata, p99, error, timeout, dan non-2xx. Protokol lengkap ada di `docs/BENCHMARK.md`.

## Test unit

```bash
npm test
```

## Uji node mati

```bash
docker compose -f docker-compose.3.yml stop shard-1
curl http://localhost:3000/health
curl http://localhost:3000/customers
curl "http://localhost:3000/customers?allow_partial=true"
curl http://localhost:3000/products
docker compose -f docker-compose.3.yml start shard-1
```


## Hasil verifikasi

- Seed 3 shard: 3000 customers, 300 products, 6000 orders.
- Distribusi customer: 993 / 1002 / 1005. Products: 300 di tiap shard.
- Revenue lintas shard: 367696000 cents, 6000 orders, rata-rata 61282,67 cents.
- Saga checkout lintas shard, kompensasi payment gagal, dan idempotency terverifikasi.
- Uji shard-1 mati dan recovery terverifikasi.
- Benchmark median req/sec 1/2/3 shard: `/customers/7` 986,40 / 422,20 / 944,14; `/customers` 406,67 / 263,00 / 217,80; `/products` 398,14 / 433,34 / 431,67. Detail dan variansi ada di `docs/BENCHMARK.md`.
