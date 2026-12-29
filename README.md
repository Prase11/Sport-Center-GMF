# GSC Booking (pilot lokal)

Booking lapangan GMF Sport Center untuk pegawai, petugas (PWA di HP), Admin GSC, dan Admin Kebijakan.
Semua data berada di laptop ini. Data contoh memakai nama fiktif, dan tidak ada sambungan ke sistem GMF.

## Menjalankan

Perlu Node.js 22 atau lebih baru.

```
npm install      # sekali saja
npm start        # membangun tampilan lalu menyalakan aplikasi
```

Buka http://localhost:3000. Saat pertama kali dijalankan, data contoh dibuat otomatis (sekitar 20 detik).
Hentikan dengan Ctrl+C. Untuk mengulang data contoh dari awal, hentikan aplikasi lalu jalankan `npm run seed`.

## Akun contoh

Semua password: `gsc12345`

| Username | Untuk mencoba |
|---|---|
| `D0002` | Pegawai TL yang belum booking: pilih slot, konfirmasi, QR |
| `D0001` | Pegawai TL dengan booking hari ini di jam berikutnya setelah data dibuat |
| `D0006` | Pegawai yang hak booking-nya dibekukan |
| `petugas` | Layar HP petugas |
| `admin` | Dashboard, booking, blokir, kuota, laporan |
| `kebijakan` | Konfirmasi No-Show, pembekuan, pengaturan, audit log |

Aplikasi memakai **tanggal dan jam laptop**, ditampilkan dalam WIB. Data contoh dibuat di sekitar hari ini, jadi
jalankan `npm run seed` lagi bila sudah beberapa hari dan ingin data yang baru.

Window mengikuti kalender sungguhan: tanggal 1–14 dibuka di hari terakhir bulan sebelumnya, dan tanggal 15 ke atas
dibuka tanggal 15, keduanya pukul 08.00. Untuk mencoba war tanpa menunggu, login sebagai `kebijakan` → Pengaturan →
Jam simulasi. Tombol **Kembali ke jam sebenarnya** mematikannya.

## Memakai data pegawai asli (uji coba)

Hentikan aplikasi, lalu jalankan `npm run import`. File `Kekuatan Pegawai 30 November 2026.xlsx` di folder ini dibaca
(kolom `Nopeg`, `Full Name`, `Unit`). Data lama dipindah ke folder `data/db-cadangan-...`.

- Login pegawai: **username = nopeg, password = nopeg**. Akun `petugas`, `admin`, `kebijakan` tetap `gsc12345`.
- Belum ada booking sama sekali; akun contoh `D0001` dan lainnya tidak ada lagi.
- Unit di luar 20 dinas (misalnya GA, GDPS) dilewati. Unit `TB...` dihitung TPB, kode stasiun dihitung TL.

**Hanya untuk uji coba di laptop.** Siapa pun yang tahu nopeg seseorang bisa login sebagai orang itu. Jangan dipakai
di Wi-Fi bersama, jangan dipasang online, dan jangan bagikan folder ini beserta file Excel atau folder `data`.
Untuk kembali ke data contoh: `npm run seed`.

## Memakai HP petugas

1. Sambungkan HP ke Wi-Fi yang sama dengan laptop. Alamatnya tampil saat aplikasi dinyalakan, misalnya `https://192.168.1.10:3443`.
   Jika Windows bertanya soal firewall, izinkan Node.js. Di laptop kantor langkah ini mungkin perlu bantuan IT.
2. Di HP, buka `https://<alamat>:3443/gsc-ca.crt`. Lewati peringatan sertifikat satu kali, lalu unduh filenya.
   - **Android**: Setelan → Keamanan → Instal sertifikat → Sertifikat CA.
   - **iPhone**: Setelan → Profil Diunduh → Instal, lalu Umum → Mengenai → Pengaturan Kepercayaan Sertifikat → aktifkan.
3. Buka `https://<alamat>:3443/petugas`, login sebagai `petugas`, lalu pilih **Pasang di layar utama**
   (iPhone: Bagikan → Tambah ke Layar Utama).

Hapus sertifikat dari HP setelah pilot selesai. File `certs/gsc-ca.key` adalah kunci rahasia: jangan dibagikan.
Jika alamat IP laptop berubah, nyalakan ulang aplikasi. Sertifikat server diperbarui sendiri dan HP tidak perlu memasang ulang.

## Demo online (Vercel)

Lihat [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md).

## Struktur

| Lokasi | Isi |
|---|---|
| `server/rules.js`, `quota.js`, `bookings.js`, `checkin.js`, `noshow.js` | Aturan booking, kuota, pembatalan, check-in, sanksi |
| `server/auth.js` | Login. `localProvider` adalah titik ganti untuk login GMF |
| `server/db.js` | Satu-satunya penghubung ke database (PGlite). Titik ganti untuk server PostgreSQL |
| `server/app.js` | API dan hak akses |
| `client/src` | Tampilan Vue |
| `test/` | Tes aturan dan API: `npm test` |
| `docs/superpowers/specs` | Dokumen desain, termasuk daftar aturan yang masih usulan |

Pengembangan tampilan: jalankan `npm run server` dan `npm run dev` di dua terminal.

## Sebelum produksi

- Keputusan resmi untuk semua butir **[Usulan]** di dokumen desain, dan verifikasi headcount 20 dinas.
- Login GMF dan sumber resmi data pegawai.
- Server PostgreSQL, cadangan data, dan uji ulang rebutan slot di sana. PGlite memproses transaksi satu per satu.
- Jalankan dengan `GSC_MODE=production` untuk mematikan data contoh dan jam simulasi.
