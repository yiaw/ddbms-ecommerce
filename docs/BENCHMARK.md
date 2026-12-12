# Protokol Benchmark Autocannon

## Perintah resmi

```bash
npx autocannon -c 20 -d 15 http://localhost:3000/customers/7
npx autocannon -c 20 -d 15 http://localhost:3000/customers
npx autocannon -c 20 -d 15 http://localhost:3000/products
```

## Konfigurasi

- 1 shard: `docker-compose.1.yml`
- 2 shard: `docker-compose.2.yml`
- 3 shard: `docker-compose.3.yml`
- Total resource database tetap: 1,5 CPU, 1536 MB.
- Dataset total sama: 3000 customers, 300 products, 6000 orders.
- Seed ulang tiap konfigurasi.
- Warm-up terpisah.
- 3–5 repetisi per endpoint per konfigurasi.
- Simpan output mentah.

## Tabel hasil

Median 3 repetisi, autocannon v9.0.0, `-c 20 -d 15`, warm-up `-c 20 -d 5` terpisah. Semua run errors/timeouts/non-2xx = 0.

| Shard | Endpoint | Req/sec median | Mean latency median ms | p99 median ms |
|---:|---|---:|---:|---:|
| 1 | /customers/7 | 986,40 | 19,78 | 45 |
| 1 | /customers | 406,67 | 48,71 | 101 |
| 1 | /products | 398,14 | 49,88 | 111 |
| 2 | /customers/7 | 422,20 | 47,78 | 115 |
| 2 | /customers | 263,00 | 75,47 | 203 |
| 2 | /products | 433,34 | 45,59 | 119 |
| 3 | /customers/7 | 944,14 | 20,71 | 88 |
| 3 | /customers | 217,80 | 91,45 | 198 |
| 3 | /products | 431,67 | 45,85 | 114 |

Hasil per repetisi (req/sec | mean ms | p99 ms):

- 1 shard `/customers/7`: 395,67|50,08|103; 986,40|19,78|44; 1076,74|18,08|45.
- 1 shard `/customers`: 380,34|52,10|113; 406,67|48,71|101; 465,67|42,42|80.
- 1 shard `/products`: 433,87|46,01|110; 383,14|51,78|144; 398,14|49,88|111.
- 2 shard `/customers/7`: 422,20|47,78|115; 390,94|53,00|394; 645,80|30,51|91.
- 2 shard `/customers`: 164,80|122,31|298; 263,00|75,47|203; 290,67|68,30|152.
- 2 shard `/products`: 445,74|44,34|119; 433,34|45,59|114; 430,80|45,92|120.
- 3 shard `/customers/7`: 799,27|24,55|97; 944,14|20,71|88; 955,87|20,44|87.
- 3 shard `/customers`: 217,80|91,45|198; 251,60|78,98|172; 206,94|96,72|245.
- 3 shard `/products`: 453,80|43,56|113; 425,27|46,49|114; 431,67|45,85|127.

## Analisis wajib

- `/customers/7` hanya satu shard, jadi tidak membagi kerja.
- `/customers` scatter-gather punya fan-out dan merge.
- `/products` membaca replika.
- Resource total tetap membatasi keuntungan scale-out.
- Cache, pool, logging, CPU aplikasi, dan ukuran respons dicatat.
- Hasil nyata: scatter-gather `/customers` melambat saat shard bertambah pada resource total tetap (median 406,67 → 263,00 → 217,80 req/sec), karena fan-out, merge, dan tiap shard hanya menerima sebagian CPU/RAM.
- `/products` relatif stabil (398,14 → 433,34 → 431,67 req/sec) karena membaca satu replika katalog.
- `/customers/7` sangat bervariasi, terutama 1 shard rep1 dan 2 shard rep2 p99 394 ms, jadi tidak boleh diklaim sebagai bukti scale-out linear. Variansi laptop, cache, logging Fastify, dan beban latar adalah keterbatasan.
- Distribusi seed: 1 shard customer 3000; 2 shard 1501/1499; 3 shard 993/1002/1005. Products 300 di tiap shard pada semua konfigurasi.
