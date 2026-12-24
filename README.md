# NEXUS Kira 16

## Menjalankan
1. Pasang Node.js LTS.
2. `npm install`
3. Salin `.env.example` menjadi `.env`.
4. `npm start`, lalu buka http://localhost:3000
5. Buka Pengaturan > Koneksi AI, tambahkan provider dan API key.

## Akses
- Tanpa `APP_PASSWORD`: hanya dari perangkat yang menjalankan server.
- Dengan `APP_PASSWORD`: bisa dari perangkat lain. Browser akan meminta sandi. Pakai HTTPS di internet, karena lewat HTTP sandi dan API key terkirim tanpa enkripsi.

## API key
Disimpan terenkripsi di `data/ai-vault.enc`. Kunci enkripsinya `ADMIN_VAULT_SECRET`, atau `data/vault.key` yang dibuat otomatis. Cadangkan folder `data` dan jangan dibagikan.
Satu koneksi bisa berisi banyak key: kalau satu kena batas atau ditolak, server mencoba key berikutnya.

## PostgreSQL
Lihat `README_DATABASE.md`.
