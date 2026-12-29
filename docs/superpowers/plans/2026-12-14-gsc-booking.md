# GSC Booking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Aplikasi booking GSC lokal yang lengkap untuk pegawai, petugas (PWA), Admin GSC, dan Admin Kebijakan.

**Architecture:** Express menyimpan semua aturan dan melayani API serta hasil build Vue. PGlite (PostgreSQL tertanam) menyimpan data di `data/`. Semua akses database lewat `db.query/db.tx` agar driver bisa diganti.

**Tech Stack:** Node 26 (ESM, JavaScript), Express 5, PGlite, Vue 3, Vite, vue-router, qrcode, jsqr, write-excel-file, node-forge, `node:test` + supertest.

**Spec:** `docs/superpowers/specs/2026-12-14-gsc-booking-design.md`

## Global Constraints

- Zona waktu Asia/Jakarta (UTC+7, tanpa DST) di semua perhitungan.
- Nilai awal pengaturan: buka 08.00; Window 2 tanggal 15; operasional 07–21; dasar 30%; maks 2 slot; batal 24 jam; check-in −15/+15 menit; pembekuan 1 bulan.
- Semua aturan dan hak akses diperiksa di server. Teks antarmuka berbahasa Indonesia.
- QR hanya berisi kode `GSC-XXXXXX`. API tidak pernah di-cache oleh PWA.
- HTTP hanya di 127.0.0.1; perangkat lain memakai HTTPS.
- Tanpa commit git: folder ini bukan repositori dan pengguna belum memintanya.

## Review Focus

1. Konfirmasi ditekan dua kali: hanya satu booking, pesan kedua jelas (Task 3).
2. Kuota tinggal 1 tetapi memesan 2 slot: ditolak utuh, tidak ada slot terkunci (Task 3).
3. Reschedule ke jam yang beririsan dengan booking lama sendiri: berhasil (Task 3).
4. Dua petugas check-in kode yang sama: yang kedua diberi tahu sudah check-in (Task 4).
5. Blokir yang mengenai sebagian jam booking: booking batal utuh, kedua slot dan kuota pulih (Task 5).

## Tasks

### Task 1: Fondasi data dan waktu
Files: `server/db.js`, `server/schema.js`, `server/time.js`, `server/clock.js`, `server/errors.js`, `server/settings.js`, `server/audit.js`; test `test/time.test.js`.
Produces: `openDb(path?) -> {query, tx, close}`; `wib(date, hour, minute=0) -> Date`; `wibParts(Date) -> {date, month, day, hour, minute}`; `monthDates(month)`, `nextMonth`, `prevMonth`, `isoWeekday(date)`; `createClock(db) -> {now(), set(date|null), simulated}`; `AppError(code, message, status, details)`; `getSettings(q)`; `audit(q, actor, action, type, id, before, after, at)`.
- [x] Tes: 31 Des 17.00Z adalah 1 Jan WIB; Februari 2028 punya 29 hari; audit_log menolak UPDATE/DELETE.

### Task 2: Window dan kuota
Files: `server/rules.js` (murni), `server/quota.js`; test `test/rules.test.js`.
Produces: `windowOpenAt(date, s) -> Date`; `allocate(capacity, departments, basePercent) -> Map<id, n>`; `monthCapacity(q, month, s)`; `quotaFor(q, month, s)`; `ensureQuota(q, month, s, now)`.
- [x] Tes: kapasitas Jan 2027 = 1233; alokasi sama dengan tabel spec 5.3; jumlah alokasi = kapasitas untuk 24 bulan; 1 dan 14 Jan dibuka 31 Des 08.00; 15 Jan dibuka 15 Jan 08.00.

### Task 3: Booking, batal, reschedule
Files: `server/bookings.js`, `server/calendar.js`; test `test/bookings.test.js`.
Produces: `createBooking(ctx, {employeeId, courtId, date, startHour, slots})`, `cancelBooking(ctx, {bookingId, employeeId})`, `rescheduleBooking(ctx, {bookingId, employeeId, courtId, date, startHour, slots})`, `releaseBooking(q, booking, status, reason, now)`, `dayCalendar(ctx, date, {employeeId, showBooker})`; `ctx = {db, clock, actor}`.
- [x] Tes: seluruh skenario booking PRD bagian 12, batas tepat waktu, dua permintaan serentak, rollback, Review Focus 1–3.

### Task 4: Check-in, No-Show, pembekuan
Files: `server/checkin.js`, `server/noshow.js`; test `test/checkin.test.js`.
Produces: `lookupCode(ctx, code)`, `checkIn(ctx, {code, attendee})`, `sweep(ctx)`, `flagNoShow`, `reviewBooking(ctx, {bookingId, decision, gscFault, reason})`, `revokeRestriction`.
- [x] Tes: 18.45 dan 19.15 diterima, 18.44 dan 19.16 ditolak; delegasi; sanksi hanya setelah konfirmasi; pembekuan mundur bila bulan berikutnya sudah ada booking; Review Focus 4.

### Task 5: Admin, laporan, API, login
Files: `server/admin.js`, `server/reports.js`, `server/auth.js`, `server/app.js`; test `test/api.test.js`.
- [x] Tes: matriks role, blokir dengan booking terdampak, export, batas percobaan login, kalender pegawai tanpa nama, Review Focus 5.

### Task 6: Data contoh, menjalankan, HTTPS
Files: `server/seed.js`, `server/index.js`, `server/cert.js`, `README.md`.
- [x] `npm start` menyala; `npm run seed` mengulang data; HTTPS bisa dijangkau lewat IP laptop.

### Task 7: Tampilan pegawai dan petugas
Files: `client/` (layout MyHC, layout petugas, layar M1–M4, 07–10, login, reschedule, PWA).
- [x] Uji browser: war, konfirmasi, batal, check-in; bandingkan dengan gambar Figma.

### Task 8: Tampilan admin dan kebijakan
Files: `client/src/views/admin/*`, `client/src/views/policy/*`.
- [x] Uji browser tiap halaman di desktop dan 390 px.
