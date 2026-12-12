# Proses Bertahap untuk Laporan DDBMS

Terakhir diperbarui: 12 Desember 2026, 21:26 WIB

Dokumen ini mencatat prosesnya, bukan cuma hasil jadi. Setiap tahap wajib punya tujuan, alat, langkah, keputusan, bukti, masalah, hasil, dan posisi bab laporan.

Aturan:
- Tahap belum dikerjakan ditandai belum, tidak ditulis seolah selesai.
- Screenshot/log/output mentah disimpan di folder `bukti/` sesuai tahap.
- Angka benchmark dan hasil uji hanya masuk laporan dari bukti nyata.
- Keputusan yang berubah dicatat alasannya, bukan dihapus diam-diam.
- Alat yang dipakai dicatat di tahapnya dan di `FLOW-DAN-LOG.md`.

## Peta tahap ke bab laporan

| Tahap | Isi proses | Bab laporan |
|---|---|---|
| 0 | Persiapan dan pemahaman soal | Pendahuluan, rumusan masalah |
| 1 | Konteks dan batasan | Pendahuluan, batasan masalah |
| 2 | Riset mendalam | Landasan teori, kajian pilihan teknologi |
| 3 | Desain dan keputusan arsitektur | Perancangan sistem |
| 4 | Prototype | Implementasi awal |
| 5 | Implementasi penuh | Implementasi |
| 6 | Pengujian fungsi dan transaksi | Pengujian |
| 7 | Kegagalan node, CAP/PACELC | Pengujian dan analisis |
| 8 | Benchmark autocannon | Pengujian kinerja dan analisis |
| 9 | Laporan PDF | Seluruh laporan |
| 10 | Presentasi YouTube | Lampiran/demo |

## Tahap 0 — Persiapan dan pemahaman soal

Status: selesai 12 Desember 2026.

Tujuan:
- Memahami syarat wajib sebelum memilih teknologi.
- Mencegah desain asal dan syarat yang terlewat.

Alat:
- Chat soal dari LMS.
- `muse.memory_search` untuk konteks tugas lama.
- `muse.exec` + `rg` untuk file lama.
- `todo.write`, `muse.write`, `muse.edit` untuk flow dan log.

Langkah:
1. Baca soal DDBMS.
2. Pisahkan syarat wajib: Docker Compose, shard/replika, fragmentasi, query, agregasi, transaksi, node mati, CAP/PACELC, benchmark, repo, PDF, YouTube.
3. Cek tugas database terdistribusi lama agar tidak dicampur dengan tugas baru.
4. Buat folder `workspace/kuliah/ddbms/`.
5. Buat `FLOW-DAN-LOG.md`.

Keputusan:
- Pahami dulu, riset dulu, buat flow, catat setiap langkah dan alat.
- Docker Compose dinyatakan eksplisit sebagai alat wajib.

Masalah/koreksi:
- Ringkasan flow awal di chat tidak menyebut Docker secara eksplisit.
- Koreksi: bagian khusus Docker Compose ditambah di atas log dan matriks syarat-alat-bukti dibuat.

Bukti:
- `FLOW-DAN-LOG.md`
- Folder bukti: `bukti/01-persiapan/`

Masuk laporan:
- Latar belakang, rumusan masalah, tujuan, batasan, metode pengerjaan.

## Tahap 1 — Konteks dan batasan

Status: sebagian selesai; beberapa konteks belum diketahui.

Sudah diketahui:
- Endpoint benchmark ditentukan soal: `/customers/7`, `/customers`, `/products`.
- Aplikasi berjalan di `localhost:3000`.
- Laptop demo RAM 8 GB.
- Hasil akhir repo, PDF, YouTube.

Belum diketahui:
- Deadline.
- Individu/kelompok.
- Rubrik dosen.
- Durasi presentasi.
- Repo publik/privat.
- CPU/OS/batas RAM Docker.

Alat:
- Chat.
- Memori dan file tugas lama.
- Log keputusan.

Bukti:
- Bagian konteks di `PETA-RISET.md`.
- Folder bukti: `bukti/01-persiapan/`.

Masuk laporan:
- Batasan masalah dan asumsi.

## Tahap 2 — Riset mendalam

Status: selesai 12 Desember 2026.

Tujuan:
- Membandingkan pilihan secara terstruktur sebelum desain dikunci.

Alat:
- `browser.deep_research`.
- Dokumentasi resmi PostgreSQL, MongoDB, Citus, Docker, autocannon.
- `muse.read`, `muse.write`, `muse.exec`, `rg`, `wc` untuk memeriksa dan menyusun hasil.

Yang diriset:
1. Stack Node.js/Fastify/Express.
2. PostgreSQL, MySQL, MongoDB, Citus.
3. Docker Compose untuk shard/replika.
4. Fragmentasi hash, range, directory, virtual bucket.
5. Shard key, hot shard, resharding.
6. Replikasi katalog.
7. Query satu shard, scatter-gather, pagination, agregasi.
8. Saga vs 2PC/XA, kompensasi, idempotency, recovery.
9. Kegagalan node, CAP, PACELC per fitur.
10. Benchmark autocannon yang adil.
11. Test matrix, README, laporan, presentasi.
12. Risiko penilaian dan jebakan umum.

Hasil:
- Rekomendasi e-commerce, Fastify, 3 PostgreSQL, application-level sharding, replikasi products, Saga.
- Alternatif Citus dan MongoDB beserta risikonya.
- Peringatan 3 shard tidak selalu lebih cepat.

Bukti:
- `RISET-MENDALAM.md` 791 baris.
- `PETA-RISET.md`.
- Folder bukti: `bukti/02-riset/`.

Masuk laporan:
- Landasan teori dan alasan pemilihan teknologi.

## Tahap 3 — Desain final

Status: selesai dan disetujui pemilik 12 Desember 2026 20:11 WIB.

Alat:
- Laporan riset.
- Matriks keputusan.
- Chat persetujuan pemilik.
- `muse.write` untuk `DESAIN-FINAL.md`.

Keputusan dikunci:
- Domain e-commerce.
- Node.js + Fastify.
- Docker Compose: 1 app + 3 PostgreSQL.
- `customers/orders/order_items/payments` shard `customer_id`.
- `inventory` shard `product_id`.
- `products` direplikasi penuh.
- 12 virtual bucket untuk konfigurasi 1/2/3 shard.
- Saga orchestration untuk checkout.
- Fail-fast default; partial hanya eksplisit.
- Benchmark utama total resource database tetap.

Bukti:
- `DESAIN-FINAL.md`.
- Folder bukti: `bukti/03-desain/`.

Masuk laporan:
- Arsitektur, skema, fragmentasi, alokasi, routing, replikasi, transaksi, kegagalan, benchmark plan.

## Tahap 4 — Prototype

Status: selesai dan runtime Docker terverifikasi 12 Desember 2026.

Tujuan:
- Membuktikan Docker Compose, routing shard, query satu shard, dan scatter-gather sebelum fitur penuh.

Alat yang sudah dipakai:
- `muse.exec`, Node.js v24.22.1, npm 10.9.4.
- `npm install fastify pg`.
- `muse.write` untuk kode dan dokumentasi.
- Python + PyYAML untuk parse Compose.
- Agen lokal laptop untuk cek Docker/Node/Git.
- `npm test` dan `node --check`.

Langkah yang sudah dikerjakan:
1. Struktur repo dibuat di `repo/`.
2. Dockerfile dan Compose 1/2/3 shard dibuat.
3. Skema PostgreSQL, seed, routing, endpoint, agregasi, Saga ditulis.
4. Unit test routing/pagination/agregasi lulus 5/5.
5. Compose YAML 1/2/3 shard berhasil diparse.
6. Docker dicek: tidak ditemukan di VM dan laptop.

Langkah lanjutan yang selesai:
1. Docker Desktop diinstall di drive Z laptop: aplikasi `Z:\Docker\DockerDesktop`, data WSL `Z:\DockerData\wsl`, Docker 29.10.1, Compose v5.8.1.
2. Registrasi instalasi lama 4.98.0 di C dibackup lalu dihapus karena file aplikasinya hilang.
3. App + 3 shard dijalankan, seed 3000 customer, 300 product, 6000 order.
4. `/customers/7` terbukti shard 0 bucket 6.
5. `/customers` scatter-gather terurut.
6. Log run disimpan di `bukti/05-implementasi/run-3-shard.log`.

Bukti:
- `bukti/04-prototype/`
- Screenshot terminal/container.
- Log routing.
- Respons endpoint.

Masuk laporan:
- Implementasi awal dan validasi arsitektur.

## Tahap 5 — Implementasi penuh

Status: selesai dan terverifikasi integrasi Docker/PostgreSQL 12 Desember 2026.

Alat:
- Docker Compose, Node.js/Fastify, PostgreSQL, SQL, Git, agen lokal laptop, scheduled task interaktif Windows untuk pull image.

Langkah wajib dicatat:
1. Skema final semua tabel.
2. Seed dataset benchmark.
3. Routing 12 virtual bucket.
4. Replikasi products.
5. Endpoint customers/products.
6. Agregasi revenue lintas shard.
7. Saga checkout, kompensasi, idempotency, recovery.
8. Health check dan penanganan shard mati.
9. README cara menjalankan.

Bukti:
- `bukti/05-implementasi/`
- Commit Git.
- Screenshot/log tiap fitur.
- Query count data per shard.

Masuk laporan:
- Implementasi sistem.

## Tahap 6 — Pengujian fungsi dan transaksi

Status: selesai untuk fungsi utama, Saga, kompensasi, dan idempotency 12 Desember 2026.

Alat:
- Test runner.
- curl/API client.
- Log aplikasi/database.
- Query SQL verifikasi.

Uji wajib:
- Routing benar.
- Data tersebar.
- Scatter-gather lengkap tanpa duplikat.
- Pagination/sorting benar.
- Replikasi products menyebar.
- Agregasi benar.
- Checkout sukses lintas shard.
- Stok habis gagal aman.
- Payment gagal memicu kompensasi.
- Retry idempoten.

Bukti:
- `bukti/06-pengujian/`
- Tabel test case, langkah, hasil diharapkan, hasil nyata, status.

Masuk laporan:
- Pengujian fungsional dan transaksi.

## Tahap 7 — Kegagalan node, CAP/PACELC

Status: selesai 12 Desember 2026, run3 bersih.

Alat:
- Docker Compose stop/start satu shard.
- curl/API client.
- Log aplikasi/database.

Langkah wajib dicatat:
1. Kondisi normal.
2. Matikan satu shard.
3. Uji `/customers/:id`, `/customers`, `/products`, agregasi, checkout.
4. Catat fail-fast/partial/stale read.
5. Hidupkan shard lagi.
6. Cek recovery, replikasi, Saga tertunda.
7. Susun CAP/PACELC per fitur dari hasil nyata.

Bukti:
- `bukti/07-node-mati/`
- Log sebelum, saat, sesudah node mati.
- Tabel perilaku per fitur.

Masuk laporan:
- Pengujian kegagalan dan analisis CAP/PACELC.

## Tahap 8 — Benchmark autocannon

Status: selesai 12 Desember 2026 21:23 WIB, 27 run, semua error/timeout/non-2xx 0.

Alat:
- autocannon v9.0.0.
- Docker Compose.
- Skrip seed.
- Skrip pencatat hasil.

Langkah wajib dicatat:
1. Catat spesifikasi mesin dan batas resource.
2. Seed dataset yang sama.
3. Konfigurasi 1 shard, warm-up, benchmark 3 endpoint.
4. Konfigurasi 2 shard, warm-up, benchmark 3 endpoint.
5. Konfigurasi 3 shard, warm-up, benchmark 3 endpoint.
6. Ulangi 3–5 kali per sel.
7. Simpan output mentah.
8. Hitung median/sebaran req/sec, mean latency, p99, error.
9. Analisis fan-out, cache, pool, resource tetap, bottleneck aplikasi.

Bukti:
- `bukti/08-benchmark/`
- Output mentah autocannon.
- Tabel dan grafik.
- Konfigurasi tiap run.

Masuk laporan:
- Pengujian kinerja dan pembahasan.

## Tahap 9 — Laporan PDF

Status: PDF 11 halaman selesai dan terverifikasi 12 Desember 2026; link repo/YouTube menyusul setelah publikasi.

Alat:
- ReportLab, pdfinfo, pdftotext, pdftoppm untuk verifikasi visual.
- Bukti dari tahap 0–8.

Struktur:
1. Pendahuluan.
2. Landasan teori.
3. Perancangan.
4. Implementasi.
5. Pengujian fungsi/transaksi.
6. Kegagalan node dan CAP/PACELC.
7. Benchmark dan analisis.
8. Kesimpulan dan keterbatasan.
9. Lampiran repo, README, link YouTube.

Bukti:
- `bukti/09-laporan/`
- PDF final terverifikasi terbuka.

## Tahap 10 — Presentasi YouTube

Status: naskah presentasi selesai; rekaman dan upload YouTube belum, menunggu channel/keputusan publikasi.

Alat rencana:
- Alat rekam layar/edit video.
- YouTube.

Alur demo:
1. Soal dan arsitektur.
2. Docker Compose dan 3 shard.
3. Bukti data tersebar.
4. Query satu shard dan scatter-gather.
5. Agregasi.
6. Saga checkout dan kompensasi.
7. Node mati.
8. Benchmark 1/2/3 shard.
9. Kesimpulan.

Bukti:
- `bukti/10-presentasi/`
- File video dan link YouTube terverifikasi.

## Format catatan tiap langkah baru

Setiap langkah baru ditambah dengan format:

```text
Waktu:
Tahap:
Tujuan:
Alat:
Langkah:
Keputusan:
Hasil/bukti:
Masalah:
Perbaikan:
Masuk bab laporan:
Status:
```


## Hasil nyata tahap 5-8

- Distribusi 3 shard: customer 993/1002/1005, products 300 tiap shard, inventory 97/103/100, orders 1986/2004/2010.
- Revenue: total_cents 367696000, order_count 6000, average_cents 61282,67.
- Checkout lintas shard CONFIRMED; payment gagal CANCELLED dan compensated.
- Idempotency: retry key sama menghasilkan order dan saga yang sama.
- Shard-1 mati: customer pemilik shard 503, customer shard sehat 200, scatter-gather dan revenue default 503, partial eksplisit 200 dari shard 0 dan 2, products 200 dari replika, checkout yang membutuhkan shard mati 503, recovery 3 shard up dan checkout berikutnya 201.
- Benchmark median req/sec: `/customers/7` 986,40 / 422,20 / 944,14 untuk 1/2/3 shard; `/customers` 406,67 / 263,00 / 217,80; `/products` 398,14 / 433,34 / 431,67.
- Scatter-gather melambat pada resource total tetap. Hasil `/customers/7` bervariasi dan tidak diklaim sebagai scale-out linear.
