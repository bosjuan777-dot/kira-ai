# NEXUS Kira 16 v8.2 — PostgreSQL Workspace Storage

## Apa yang ditambahkan
- Backend tetap Node.js + Express.
- PostgreSQL menyimpan satu workspace untuk satu pemilik.
- Workspace otomatis disinkronkan saat server dan database aktif; localStorage tetap menjadi fallback/offline cache.
- Endpoint `GET /api/workspace` dan `PUT /api/workspace` dilindungi APP_PASSWORD bila diisi.
- Skema database dibuat otomatis saat server mulai.
- Redis tidak diwajibkan untuk penggunaan pribadi satu pengguna; dapat ditambahkan kemudian bila benar-benar diperlukan.

## Menjalankan PostgreSQL lokal dengan Docker
1. Salin `.env.example` menjadi `.env`.
2. Atur `POSTGRES_PASSWORD` yang kuat di `.env`.
3. Atur `DATABASE_URL=postgresql://nexus_user:PASSWORD@127.0.0.1:5432/nexus_kira16`.
4. Jalankan `docker compose up -d postgres`.
5. Jalankan `npm install`, lalu `npm start`.
6. Buka `/health`; status harus menunjukkan `database: connected`.
7. Workspace akan dimuat dari PostgreSQL atau disalin dari penyimpanan lokal saat belum ada data cloud.

## Catatan data dan batasan
- File biner yang dipilih pada Project Workspace belum diunggah ke server; fitur tersebut tetap lokal.
- Sinkronisasi berjalan saat database aktif; tanpa itu penyimpanan lokal tetap berjalan.
- Untuk pemakaian satu pemilik, satu record workspace JSONB cukup sederhana. Jika data tumbuh besar, pisahkan file dan entitas ke tabel khusus/object storage.
- Backup volume PostgreSQL secara berkala. Jangan mengekspos port database ke internet.
- Gunakan HTTPS saat deployment publik dan simpan `.env` di luar Git.
- PostgreSQL belum dapat aktif tanpa `DATABASE_URL` dan server PostgreSQL yang berjalan. Provider AI, dan server hosting harus diisi oleh pemilik.
