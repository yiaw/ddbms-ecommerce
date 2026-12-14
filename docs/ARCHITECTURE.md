# Arsitektur DDBMS E-Commerce

## Komponen

```text
Client/autocannon
        |
        v
Fastify app :3000
  - shard router
  - scatter-gather
  - partial aggregation
  - Saga orchestrator
        |
        +-- shard-0 PostgreSQL
        +-- shard-1 PostgreSQL
        +-- shard-2 PostgreSQL
```

## Fragmentasi dan alokasi

| Tabel | Strategi | Shard key | Alasan |
|---|---|---|---|
| customers | Horizontal shard | customer_id | Query customer satu shard |
| orders | Horizontal shard | customer_id | Kolokasi dengan customer |
| order_items | Horizontal shard | customer_id | Kolokasi dengan order |
| payments | Horizontal shard | customer_id | Kolokasi dengan order |
| inventory | Horizontal shard | product_id | Otoritas stok tunggal |
| products | Replikasi penuh | product_id | Katalog referensi dibaca dari replika |
| saga_transactions | Shard customer | customer_id | Recovery mengikuti order |
| idempotency_keys | Shard pemilik operasi | key operasi | Retry aman |

Routing: hash stabil `kind:id`, modulo 12 virtual bucket, bucket modulo jumlah shard aktif.

## Query

- `/customers/:id`: satu shard.
- `/customers`: scatter-gather paralel, merge, sort, pagination.
- `/products`: satu replika katalog sehat.
- `/stats/revenue`: partial sum/count per shard, average dari total sum/total count.

## Saga checkout

1. Order PENDING di shard customer.
2. Reservasi inventory atomik di shard product.
3. Payment simulasi.
4. Order CONFIRMED.
5. Saga COMPLETED.

Kompensasi: release inventory, cancel order, Saga COMPENSATED. Idempotency key mencegah retry menggandakan operasi.

## Kegagalan dan CAP/PACELC

- Customer shard mati: fail-fast.
- Scatter-gather/agregasi: fail-fast default, partial hanya eksplisit.
- Products: replika boleh stale saat primary mati, tulis ditolak/gagal replikasi dicatat.
- Checkout: tidak konfirmasi tanpa reservasi pasti.
- Analisis CAP/PACELC per fitur dari hasil uji node mati ada di bawah.

| Fitur | Saat shard-1 mati | CAP | PACELC | Bukti |
|---|---|---|---|---|
| Customer satu shard sehat | 200 | Tersedia untuk partisi sehat | Latensi rendah | customer 7 |
| Customer shard mati | 503 fail-fast | Konsistensi di atas ketersediaan untuk data itu | Menolak daripada data salah | customer 3 |
| Scatter-gather default | 503 | Konsistensi kelengkapan | Latensi timeout demi kelengkapan | failed_shards [1] |
| Scatter-gather partial | 200 partial | Ketersediaan dengan kelengkapan dikorbankan | Hasil cepat tetapi tidak lengkap | queried [0,2], total 1998 |
| Revenue default | 503 | Konsistensi agregat | Menunggu/menolak demi total benar | aggregation_incomplete |
| Revenue partial | 200 partial | Ketersediaan, total tidak lengkap | Latensi ditukar kelengkapan | failed [1] |
| Products replika | 200 | Ketersediaan baca | Stale mungkin | replica_shard 0 |
| Checkout inventory mati | 503 CANCELLED | Konsistensi stok | Tidak konfirmasi tanpa reservasi | compensated false karena reservasi tidak terjadi |
| Checkout order shard mati | 503 | Konsistensi order | Fail-fast | shard_unavailable |
| Recovery | 3 shard up, checkout 201 | Kembali normal | - | after_checkout |
## Batasan replikasi products dan jalur migrasi

Replikasi `products` saat ini dilakukan aplikasi: penulisan katalog disebarkan sinkron ke semua shard aktif, pembacaan dilayani satu replika sehat. Batasannya, shard yang mati saat penulisan bisa tertinggal (stale) sampai sinkronisasi berikutnya, dan tidak ada jaminan urutan antar penulisan bersamaan. Ini diterima untuk katalog yang jarang berubah, dan stok otoritatif sengaja tidak ikut direplikasi.

Jalur migrasi produksi: jadikan satu shard sebagai publisher PostgreSQL logical replication untuk tabel `products`, shard lain sebagai subscriber, dengan `wal_level=logical` dan slot replikasi per subscriber. Aplikasi berhenti menyebarkan penulisan katalog dan cukup menulis ke publisher. Yang harus diuji sebelum migrasi: konflik primary key saat reseed, lag replikasi, dan perilaku subscriber yang tertinggal lama.
