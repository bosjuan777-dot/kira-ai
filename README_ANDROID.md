# NEXUS Kira 16 — Android / PWA Ready

Paket ini menambahkan dukungan instalasi PWA dan kerangka Capacitor Android tanpa mengganti fitur workspace yang sudah ada.

## Opsi A — Pasang seperti aplikasi di Android (PWA)
1. Jalankan server pada komputer/hosting HTTPS:
   - `npm install`
   - `npm start`
2. Buka alamat situs dari Chrome Android.
3. Pilih menu Chrome (⋮) → **Install app** atau **Tambahkan ke layar utama**.
4. Ikon NEXUS Kira akan muncul seperti aplikasi. PWA membutuhkan HTTPS kecuali localhost.

Catatan: PWA tidak membuat APK. Chat AI tetap memerlukan koneksi internet dan konfigurasi API yang sudah didukung aplikasi. Workspace lokal tersimpan di penyimpanan browser/perangkat.

## Opsi B — Buat APK Android dengan Capacitor
Diperlukan komputer dengan Node.js LTS, Android Studio, Android SDK, dan JDK yang sesuai.
1. Buka terminal di folder `nexus16`.
2. Jalankan:
   - `npm install`
   - `npx cap add android`
   - `npx cap sync android`
   - `npx cap open android`
3. Di Android Studio tunggu Gradle sync, lalu pilih **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. APK debug biasanya berada di `android/app/build/outputs/apk/debug/app-debug.apk`.

Untuk build berikutnya setelah mengubah web:
- `npx cap sync android`

## Penting
- Folder Android native belum dibundel karena dibuat oleh Capacitor CLI di komputer yang memiliki Android toolchain.
- APK belum dikompilasi atau diuji pada perangkat di paket ini.
- Jangan deploy server Express ke publik dengan rahasia/API key di sisi browser. Pindahkan rahasia ke backend aman sebelum distribusi publik.
- PWA offline hanya menyimpan shell aplikasi; layanan AI membutuhkan internet.
