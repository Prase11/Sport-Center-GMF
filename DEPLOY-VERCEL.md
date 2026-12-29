# Memasang demo di Vercel

Vercel menjalankan tampilan dan server. Datanya disimpan di database PostgreSQL online (Neon).

**Hanya untuk demo dengan data contoh (nama fiktif).** Alamatnya bisa dibuka siapa saja di internet.
Jangan memasukkan data pegawai asli; `npm run import` memang menolak database online.

## 1. Buat database

1. Di vercel.com, buka proyeknya, lalu **Storage** → **Create Database** → **Neon**.
2. Pilih region **Singapore**, lalu hubungkan ke proyek ini. Vercel mengisi `DATABASE_URL` sendiri.
3. Buka database itu, lalu salin `DATABASE_URL` (tombol *Show secret* / *.env.local*).

## 2. Isi data contoh (dari laptop, sekali saja)

Di PowerShell, di folder proyek. Ganti teks di dalam tanda kutip:

```powershell
$env:DATABASE_URL = "tempel DATABASE_URL di sini"
$env:GSC_DEMO_PASSWORD = "password-demo-pilihan-anda"
$env:GSC_RESET_DB = "yes"
npm run seed
Remove-Item Env:DATABASE_URL, Env:GSC_DEMO_PASSWORD, Env:GSC_RESET_DB
```

Tunggu sampai muncul **"Data contoh dibuat ulang"** (bisa beberapa menit).
`GSC_RESET_DB=yes` menghapus seluruh data aplikasi di database itu sebelum mengisinya lagi.

Baris terakhir penting: tanpa itu, `npm run seed` berikutnya di terminal yang sama akan mengenai database online.

## 3. Deploy ulang

Di Vercel: **Deployments** → menu `⋯` pada deployment terbaru → **Redeploy**.

## Akun

`D0001`, `D0002`, `D0006`, `petugas`, `admin`, `kebijakan`, semuanya memakai password yang Anda isi di langkah 2.

## Yang berbeda dari versi laptop

- PWA petugas langsung bisa dipakai di HP lewat `https://<alamat>.vercel.app/petugas`, tanpa memasang sertifikat.
- Data contoh dibuat di sekitar tanggal saat `seed` dijalankan. Jalankan langkah 2 lagi di hari demo.
- Pembatas salah password dihitung per server, jadi tidak seketat versi laptop.
- Paket Hobby Vercel hanya untuk pemakaian non-komersial.
