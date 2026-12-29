# Memasang demo di Vercel

Vercel menjalankan tampilan dan server. Datanya disimpan di database PostgreSQL online (Neon).

**Hanya untuk demo dengan data contoh (nama fiktif).** Alamatnya bisa dibuka siapa saja di internet.
Jangan memasukkan data pegawai asli; `npm run import` memang menolak database online.

## 1. Buat database

1. Di vercel.com, buka proyeknya, lalu **Storage** → **Create Database** → **Neon**.
2. Pilih region **Singapore**, lalu hubungkan ke proyek ini. Vercel mengisi `DATABASE_URL` sendiri.
3. Buka database itu, lalu salin `DATABASE_URL` (tombol *Show secret* / *.env.local*).

## 2. Atur password demo

Di Vercel: **Settings** → **Environment Variables** → tambah `GSC_DEMO_PASSWORD` berisi password pilihan Anda.

## 3. Deploy ulang

**Deployments** → menu `⋯` pada deployment terbaru → **Redeploy**. Saat halaman pertama kali dipakai login,
server mengisi data contoh sendiri (bisa puluhan detik).

Untuk mengosongkan booking sebelum demo: login sebagai admin → **Dashboard** → **Reset data demo**. Pegawai, akun, dinas,
dan pengaturan tetap ada. Tombol ini tidak ada di mode produksi.

Untuk mengulang seluruh data contoh dari awal: buka database di Neon → **SQL Editor**, jalankan
`drop schema public cascade; create schema public;` lalu **Redeploy**. Perintah itu menghapus seluruh isi database.

Dari laptop, `npm run seed` dengan `DATABASE_URL` dan `GSC_RESET_DB=yes` juga bisa, tetapi jaringan kantor
dapat memutus koneksi ke database.

## Menambah beberapa peserta demo

Di **Environment Variables**, tambah `GSC_DEMO_PEOPLE` dengan format `nopeg,Nama,Dinas`, dipisah titik koma:

```
100001,Nama Satu,TL;100002,Nama Dua,TJ
```

Lalu **Redeploy**. Login memakai nopeg itu dan `GSC_DEMO_PASSWORD`. Masukkan hanya orang yang setuju namanya tampil.
Menghapus baris dari variabel tidak menghapus akunnya.

## Akun

`D0001`, `D0002`, `D0006`, `petugas`, `admin`, `kebijakan`, semuanya memakai password yang Anda isi di langkah 2 (`GSC_DEMO_PASSWORD`).

## Yang berbeda dari versi laptop

- PWA petugas langsung bisa dipakai di HP lewat `https://<alamat>.vercel.app/petugas`, tanpa memasang sertifikat.
- Data contoh dibuat di sekitar tanggal saat `seed` dijalankan. Ulangi data contoh di hari demo (lihat langkah 3).
- Pembatas salah password dihitung per server, jadi tidak seketat versi laptop.
- Paket Hobby Vercel hanya untuk pemakaian non-komersial.
