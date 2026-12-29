# GSC Booking: Dokumen Desain Pilot Lokal

Tanggal: 14 Desember 2026
Status: disetujui pengguna, 14 Desember 2026
Sumber:
- `GSC_PRD_Web_Booking_System.docx` v0.1 (draft)
- `GSC_Rangkuman_Aturan_Booking.docx` (draft kerja, 14 Desember 2026)
- Figma [GMF Sport Center - Booking UI](https://www.figma.com/design/cB8XC5vhtPcHao7nPcwiFL/GMF-Sport-Center---Booking-UI?node-id=0-1), halaman "Desain v1", 11 layar

Tanda **[Usulan]** berarti aturan yang belum diputuskan di PRD maupun Rangkuman Aturan dan diisi dalam desain ini. Aturan tersebut bukan keputusan resmi GMF dan perlu disetujui pemilik kebijakan sebelum produksi.

## 1. Tujuan

Pegawai GMF dapat memesan tiga lapangan GSC secara mandiri dan adil, tanpa double booking. Petugas mengonfirmasi kedatangan dari HP. Admin memantau pemakaian, kuota, dan No-Show.

Versi ini adalah pilot lokal: semua aturan berjalan sungguhan, tetapi aplikasi dan data berada di satu laptop, memakai data contoh, dan tidak terhubung ke sistem GMF.

**Termasuk**
- FR-01 sampai FR-20 di PRD, dengan login lokal sebagai pengganti sementara identitas GMF.
- PWA petugas untuk scan QR dan konfirmasi kedatangan.
- Export Excel untuk laporan dan daftar booking, sesuai Figma.

**Tidak termasuk**
- Semua yang disebut PRD bagian 1.2.
- Login GMF/SSO, HRIS, dan impor data pegawai dari Excel.
- Email, WhatsApp, atau push notification. Pemberitahuan hanya tampil di dalam aplikasi.
- Check-in offline.
- Pelepasan sisa kuota ke pool bersama.
- Memakai jatah pegawai lain. Rangkuman Aturan membolehkannya dengan persetujuan dan pencatatan, tetapi detailnya belum diputuskan.

**Yang harus dihindari**
- Dua booking aktif pada slot yang sama, atau kuota terpotong tanpa booking.
- Sanksi yang jatuh otomatis tanpa diperiksa manusia.
- Petugas mengira check-in tersimpan padahal gagal.
- Aturan yang tersebar di tampilan sehingga sulit diperiksa atau diganti IT.

## 2. Pendekatan

| Pilihan | Kelebihan | Kekurangan |
|---|---|---|
| **Vue + Vite, Express, PGlite (dipilih)** | Tampilan dan aturan terpisah; database memakai bahasa PostgreSQL; tidak perlu memasang server database | Dua bagian untuk dirawat; uji rebutan slot perlu diulang di PostgreSQL server |
| Next.js + PGlite/SQLite | Satu kerangka untuk semuanya | Ditolak pengguna |
| Laravel + SQLite | Login dan hak akses bawaan | Composer belum ada; SQLite berbeda dari PostgreSQL |
| Semua data di browser | Paling cepat | Data tidak terbagi antar-perangkat, sehingga check-in dari HP tidak mungkin |

Pengguna memilih Vue, data lokal, PWA petugas di Wi-Fi yang sama, tampilan dari Figma, dan formula kuota dinas. Express dan PGlite adalah usulan yang dikonfirmasi lewat persetujuan dokumen ini.

## 3. Susunan sistem

```
Browser pegawai/admin ─┐
                       ├─ HTTPS, Wi-Fi yang sama ─> Express di laptop ─> PGlite (folder data/)
PWA petugas di HP ─────┘                            (aturan + API)
```

- `client/`: satu aplikasi Vue. Menu dan tampilan mengikuti role.
- `server/`: Express. Melayani API dan hasil build Vue, sehingga cukup satu alamat dan satu perintah.
- Aturan inti (window, kuota, pembatalan, No-Show) berupa modul tersendiri yang bisa diuji tanpa server maupun tampilan.
- Dua titik ganti dibuat terpisah: **penyedia login** dan **sumber data pegawai**.
- Hanya satu proses server yang membuka database.
- Semua pemeriksaan aturan dan hak akses dilakukan di server.

## 4. Role

| Role | Dapat melakukan |
|---|---|
| Pegawai | Melihat kalender, booking, melihat booking sendiri, batal, reschedule |
| Petugas | Melihat booking harian, scan/ketik kode, check-in |
| Admin GSC | Lapangan, jadwal komunitas, blokir, dinas dan headcount, booking, laporan, check-in cadangan, pengajuan No-Show |
| Admin Kebijakan | Parameter aturan, konfirmasi No-Show, pembekuan, pengecualian, audit log |

Satu akun dapat memiliki lebih dari satu role. Pegawai lain melihat nama, nopeg, dinas, dan olahraga pemesan di jadwal, tanpa kode booking (diputuskan pengguna 15 Desember 2026). Lapangan dengan lebih dari satu olahraga mewajibkan pemesan memilih salah satu. Petugas melihat nama, ID, dan dinas pemesan pada booking hari itu saja.

## 5. Aturan booking

Semua waktu memakai Asia/Jakarta.

### 5.1 Window
- Window 1: dibuka di hari terakhir bulan sebelumnya, untuk tanggal 1–14.
- Window 2: dibuka tanggal 15, untuk tanggal 15 sampai akhir bulan.
- Keduanya dibuka pukul 08.00 **[Usulan]**.
- Setelah dibuka, sebuah slot dapat dipesan sampai waktu mulainya **[Usulan]**.

### 5.2 Booking
- Slot 60 menit, 07.00–21.00 setiap hari.
- Satu booking berisi slot berurutan di satu lapangan pada satu tanggal, maksimum 2 jam sesuai Figma **[Usulan]**. Rangkuman Aturan memberi contoh 3 jam tetapi belum menetapkan batas.
- Satu booking aktif atau terpakai per pegawai per bulan. Bulan ditentukan oleh tanggal pemakaian.
- Jatah mengikuti akun yang login.
- Jika booking dibuat kurang dari 24 jam sebelum mulai, aplikasi memperingatkan bahwa booking tidak bisa dibatalkan sendiri.

**Sistem war (siapa cepat dia dapat)**
- Sebelum window dibuka, kalender menampilkan hitung mundur. Yang menentukan adalah jam server, bukan jam perangkat.
- Memilih slot belum mengunci apa pun. Slot menjadi milik pegawai setelah **Konfirmasi booking** berhasil disimpan server.
- Jika kalah cepat, pegawai melihat pesan "Slot baru saja diambil" dan kalender diperbarui. Jatah dan kuota tidak berkurang.
- Kuota dinas tetap berlaku. Jika kuota dinas habis, pegawai dinas itu tidak bisa booking lagi di bulan tersebut walaupun slot masih kosong, dan aplikasi menjelaskan alasannya.

Pemeriksaan slot, jatah, kuota, dan pembekuan terjadi dalam satu transaksi. Database juga memiliki batasan unik untuk slot aktif dan untuk jatah pegawai per bulan. Jika satu langkah gagal, tidak ada yang tersimpan.

### 5.3 Kuota dinas
- Kapasitas bulan = seluruh slot dikurangi jadwal komunitas dan blokir admin.
- Kuota dinas = 30% kapasitas dibagi rata + 70% menurut headcount, dibulatkan dengan metode sisa terbesar. Jika sisanya sama, urutan kode dinas yang menentukan.
- Formula berlaku untuk **semua jam**. Label "bebas kuota" di kalender Figma tidak dipakai, keputusan pengguna 14 Desember 2026.
- Contoh Januari 2027: 1.302 slot − 69 slot komunitas = **1.233 slot**. Dengan headcount Rangkuman Aturan (5.113 pegawai), hasilnya:

| TL | TJ | TPB | TC | TM | TQ | TV | TN | TF | TR |
|---|---|---|---|---|---|---|---|---|---|
| 200 | 172 | 123 | 83 | 81 | 60 | 57 | 52 | 51 | 51 |

| TE | TH | TP | TZ | TD | TU | TA | TS | TI | TX |
|---|---|---|---|---|---|---|---|---|---|
| 46 | 39 | 32 | 31 | 31 | 30 | 27 | 23 | 22 | 22 |

  Delapan dinas yang tampil di dashboard Figma cocok dengan hasil ini.
- Kuota dikunci saat Window 1 bulan itu dibuka, dan tidak dihitung ulang setelahnya **[Usulan]**. Jika server mati saat window dibuka, penguncian dilakukan sebelum booking pertama diproses.
- Dinas pemesan dicatat saat booking. Pindah dinas tidak mengubah atribusi booking lama.
- Tidak ada rollover. Window 1 boleh memakai seluruh kuota bulan itu, dan admin melihat sisanya per dinas **[Usulan]**.

### 5.4 Batal dan reschedule
- Batal mandiri boleh sampai tepat 24 jam sebelum mulai. Slot, kuota, dan jatah bulanan kembali **[Usulan untuk jatah]**.
- Reschedule tunduk pada tenggat yang sama, dan slot barunya harus berada di bulan yang sama **[Usulan]**. Pelepasan booking lama dan pembuatan booking baru terjadi dalam satu transaksi. Jika slot baru gagal didapat, booking lama tetap berlaku. Booking baru mendapat kode baru.
- Saat admin memblokir slot yang sudah dipesan, aplikasi menampilkan booking terdampak dan meminta alasan. Setelah disetujui, booking tersebut batal utuh tanpa sanksi, serta kuota dan jatahnya kembali **[Usulan]**.

### 5.5 Check-in dan No-Show
- Check-in dibuka 15 menit sebelum mulai sampai 15 menit setelah mulai, sesuai Figma **[Usulan]**.
- Booking tanpa check-in setelah batas itu masuk status **Perlu diperiksa**.
- Tombol **Tandai No-Show** milik Admin GSC aktif setelah batas check-in lewat. Tombol ini hanya mengajukan dengan catatan, dan sanksi belum berlaku **[Usulan]**.
- Admin Kebijakan memilih satu dari tiga hasil, selalu dengan alasan:
  - **No-Show**: pembekuan diterapkan.
  - **Ternyata hadir**: dicatat sebagai check-in susulan.
  - **Dibebaskan**: tanpa sanksi. Jika penyebabnya kendala GSC, kuota dan jatah bulanan kembali.
- Pegawai melihat status dan alasannya di aplikasi. Keberatan disampaikan di luar aplikasi, lalu Admin Kebijakan dapat mencabut pembekuan dengan alasan **[Usulan]**.
- Pembekuan berlaku satu bulan kalender setelah bulan konfirmasi. Jika pegawai sudah memiliki booking di bulan itu atau sudah dibekukan, pembekuan mundur ke bulan berikutnya yang kosong **[Usulan]**.

### 5.6 Status booking

```
Terkonfirmasi ─┬─> Check-in
               ├─> Dibatalkan pegawai
               ├─> Dibatalkan admin
               └─> Perlu diperiksa ─┬─> No-Show
                                    ├─> Check-in (susulan)
                                    └─> Dibebaskan
```

Reschedule mengubah booking lama menjadi Dibatalkan pegawai, dengan tautan ke booking penggantinya.

## 6. Tampilan

Figma adalah acuan visual. Pegawai dan admin memakai gaya MyHC dengan sidebar. Petugas memakai layar HP 390 px.

| Layar Figma | Isi |
|---|---|
| M1 Booking Lapangan | Info jatah, kuota, dan window; kalender per tanggal; pilihan slot |
| M2 Konfirmasi | Ringkasan, dampak pada jatah dan kuota, batas pembatalan |
| M3 Booking Berhasil | Kode, QR, jendela check-in, unduh QR |
| M4 Booking Saya | Booking aktif, QR, pembatalan, riwayat |
| M5 Dashboard Admin | Kapasitas, pemakaian kuota dinas, booking hari ini, export |
| M6 Booking & Check-in | Daftar booking, check-in cadangan, Tandai No-Show |
| 07–10 Petugas | Jadwal hari ini, verifikasi, berhasil, ditolak |

**Layar yang belum ada di Figma**, dibuat mengikuti gaya yang sama:
- Umum: login, tampilan HP untuk halaman pegawai.
- Pegawai: reschedule, hitung mundur window, keadaan kuota habis dan hak booking dibekukan.
- Admin GSC: Jadwal & Blokir, Kuota Dinas, Laporan, kalender mingguan/bulanan.
- Admin Kebijakan: konfirmasi No-Show, pembekuan, pengaturan, audit log.

**Penyesuaian dari Figma**
- Label "bebas kuota" dihapus.
- Menu MyHC di luar Sport Center tampil tetapi tidak aktif.
- Logo GMF di Figma masih kotak kosong. Kotak itu dipertahankan sampai file logo tersedia.

**Alur petugas**

1. Petugas memindai QR, mengetik kode, atau memilih dari daftar hari itu.
2. Aplikasi menampilkan data booking. QR hanya berisi kode, tanpa data pribadi.
3. Petugas mencocokkan ID card. Jika yang datang bukan pemesan, petugas mengisi nama atau NIK peserta.
4. Petugas menekan **Check-in sekarang**. Tanda berhasil muncul hanya setelah server menyimpan.

Kode yang salah, sudah dipakai, dibatalkan, bukan untuk hari itu, atau di luar waktu check-in masing-masing mendapat pesan yang jelas. Jika koneksi putus, tombol konfirmasi dinonaktifkan dan aplikasi memberi tahu petugas. Data booking tidak disimpan di cache HP.

Tampilan berbahasa Indonesia, dapat dipakai di desktop dan HP.

## 7. Data

Entitas mengikuti PRD bagian 9, dengan perubahan berikut:

- `CourtSlot` tidak disimpan sebagai tabel. Ketersediaan dihitung dari jam operasional, jadwal komunitas, blokir, dan booking aktif.
- Tambahan: `Account` (password ter-hash, role), `Session`, `AdminBlock`, dan `Setting`.
- `AuditLog` hanya bisa ditambah, tidak bisa diubah dari aplikasi. Password dan sesi tidak pernah masuk log.

Yang dapat diatur admin: jam buka window, batas tanggal window, jam operasional, persentase kuota, durasi maksimum, tenggat batal, toleransi check-in, dan lama pembekuan. Perubahan tidak berlaku surut pada kuota yang sudah dikunci atau booking yang sudah ada.

**Data contoh**: nama dan headcount 20 dinas dari Rangkuman Aturan, sekitar 200 pegawai fiktif, akun untuk tiap role, dan beberapa booking. Kuota dihitung dari headcount dinas, bukan dari jumlah pegawai contoh. Headcount masih harus diverifikasi pemilik data kepegawaian.

## 8. Menjalankan secara lokal

- Satu perintah untuk menyalakan aplikasi, dan satu perintah untuk mengulang data contoh.
- **Jam simulasi**: khusus mode lokal, Admin Kebijakan dapat mengubah "waktu sekarang" untuk mencoba pembukaan window, tenggat batal, dan No-Show tanpa menunggu tanggalnya. Spanduk tampil selama fitur ini aktif, dan fitur ini tidak tersedia di mode produksi.
- **HTTPS**: diperlukan untuk kamera dan pemasangan PWA. Sertifikat lokal dibuat otomatis di laptop dan dipasang sekali di tiap HP petugas. Kunci privatnya tetap di laptop, dan sertifikat dihapus dari HP setelah pilot selesai.
- Alamat IP laptop bisa berubah. Saat aplikasi dinyalakan ulang, sertifikat server diperbarui tanpa memasang ulang sertifikat di HP.

**Risiko yang diuji paling awal:** firewall laptop atau isolasi perangkat di Wi-Fi dapat menghalangi HP. Sambungan HP ke laptop, pemasangan PWA, dan kamera dicoba sebelum fitur petugas dibangun penuh. Jika terhalang, alur petugas tetap bisa dipakai di browser laptop dengan mengetik kode.

## 9. Pengujian

Seluruh skenario PRD bagian 12 menjadi tes otomatis, ditambah:
- jumlah kuota semua dinas selalu sama dengan kapasitas, dan Januari 2027 menghasilkan tabel di bagian 5.3;
- tepat pada batas tenggat batal, pembukaan window, dan batas check-in;
- pergantian tahun, Februari, dan tahun kabisat;
- dua permintaan bersamaan untuk slot yang sama, untuk jatah pegawai yang sama, dan untuk kuota terakhir dinas;
- kegagalan di tengah transaksi tidak meninggalkan slot atau kuota yang terpotong;
- tiap role ditolak saat mengakses fitur role lain;
- pembekuan ketika pegawai sudah memiliki booking di bulan berikutnya.

PGlite memproses transaksi satu per satu, jadi lulus uji bersamaan di sini belum membuktikan perilaku di PostgreSQL server. Uji tersebut wajib diulang sebelum produksi.

## 10. Diserahkan kepada pembuat

Struktur file, pustaka pendukung, bentuk API, dan cara membuat kode booking dengan format `GSC-XXXXXX` seperti di Figma (unik dan acak). Kalender pegawai dan layar petugas ditunjukkan lebih dulu, sebelum layar yang belum ada di Figma dibuat.

## 11. Sebelum produksi

- Keputusan resmi untuk semua butir **[Usulan]**.
- Login GMF serta sumber resmi data pegawai, dinas, dan headcount.
- Server PostgreSQL, cadangan data, dan uji beban pada jam pembukaan window.
- Peninjauan keamanan oleh IT.
