// Data contoh di sekitar tanggal hari ini. Semua nama pegawai fiktif; kejadian dibuat lewat aturan
// yang sama dengan aplikasi, jadi tanggal yang window-nya belum dibuka memang masih kosong.
import { rmSync } from 'node:fs'
import { connect } from 'node:net'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuthSeed } from './seed-accounts.js'
import { cancelBooking, createBooking } from './bookings.js'
import { checkIn, sweep } from './checkin.js'
import { fixedClock } from './clock.js'
import { openDatabase } from './db.js'
import { AppError } from './errors.js'
import { reviewBooking } from './noshow.js'
import { DEPARTMENTS, seedBase } from './seed-base.js'
import { windowOpenAt } from './rules.js'
import { DEFAULTS } from './settings.js'
import { monthDates, prevMonth, wib, wibParts } from './time.js'

const FIRST = ['Agus', 'Bayu', 'Citra', 'Dian', 'Eka', 'Farah', 'Galih', 'Hana', 'Indra', 'Joko', 'Kartika', 'Lukman',
  'Maya', 'Nanda', 'Oki', 'Putri', 'Rangga', 'Sinta', 'Tegar', 'Umar', 'Vina', 'Wahyu', 'Yuni', 'Zaki']
const LAST = ['Saputra', 'Wijaya', 'Lestari', 'Kusuma', 'Permana', 'Anggraini', 'Firmansyah', 'Maharani', 'Setiawan',
  'Utami', 'Ramadhan', 'Puspita', 'Gunawan']

// Tokoh contoh, sama seperti di Figma, ditambah dua keadaan yang berguna untuk dicoba.
const PEOPLE = [
  ['Andi Pratama', 'TL'], ['Budi Santoso', 'TL'], ['Dewi Laksmi', 'TJ'], ['Rudi Hakim', 'TC'], ['Sari Wulan', 'TPB'], ['Fajar Hidayat', 'TM'],
]

const SPORTS = { 1: ['Futsal', 'Basketball'], 2: ['Tennis', 'Volleyball'], 3: ['Mini Soccer'] }

function random(seed) {
  let x = seed
  return (n) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n) }
}

export async function seedDemo(db, now = new Date()) {
  await seedBase(db)
  const pick = random(2027)
  const total = DEPARTMENTS.reduce((a, d) => a + d[1], 0)
  const people = [...PEOPLE]
  let n = 0
  for (const [code, headcount] of DEPARTMENTS)
    for (let i = Math.max(3, Math.round((194 * headcount) / total)); i > 0; i--, n++)
      people.push([`${FIRST[n % FIRST.length]} ${LAST[Math.floor(n / FIRST.length + n) % LAST.length]}`, code])
  const employees = []
  for (const [i, [name, dept]] of people.entries()) {
    const nik = `D${String(i + 1).padStart(4, '0')}`
    const { id } = await db.one(
      `insert into employees (nik, full_name, department_id) select $1, $2, id from departments where code = $3 returning id`,
      [nik, name, dept])
    employees.push({ id, nik, name })
  }
  await createAuthSeed(db, employees)

  const [andi, , dewi, rudi, sari, fajar] = employees
  const today = wibParts(now)
  const last = prevMonth(today.month)
  const opening = (date) => windowOpenAt(date, DEFAULTS)
  const clock = fixedClock(opening(`${last}-01`))
  const as = (actor) => ({ db, clock, actor })
  const petugas = as('Petugas GSC (petugas)')

  /** Booking dibuat tepat saat window-nya dibuka. Null bila belum dibuka atau slotnya bentrok. */
  const book = async (who, courtId, date, startHour, slots, code) => {
    if (opening(date) > now) return null
    await clock.set(opening(date))
    try {
      const b = await createBooking(as(`${who.name} (${who.nik})`),
        { employeeId: who.id, courtId, date, startHour, slots, sport: SPORTS[courtId][pick(SPORTS[courtId].length)] })
      if (code) await db.query(`update bookings set code = $2 where id = $1`, [b.id, code])
      return { ...b, code: code ?? b.code }
    } catch (err) {
      if (err instanceof AppError) return null
      throw err
    }
  }
  const arrive = async (b) => {
    await clock.set(new Date(b.starts_at.getTime() - 5 * 60_000))
    await checkIn(petugas, { code: b.code, attendee: { type: 'booker' } })
  }

  // Bulan lalu: riwayat Andi, dan Fajar yang No-Show sehingga dibekukan bulan ini.
  const history = await book(andi, 3, `${last}-12`, 8, 2, 'GSC-3HD9XA')
  const missed = await book(fajar, 1, `${last}-10`, 12, 1)
  await clock.set(wib(`${last}-11`, 8))
  await sweep(petugas)
  await reviewBooking(as('Admin Kebijakan (kebijakan)'),
    { bookingId: missed.id, decision: 'no_show', reason: 'Tidak ada yang hadir, sudah dikonfirmasi ke pemesan.' })
  await arrive(history)

  // Hari ini: Andi mulai di jam berikutnya supaya check-in bisa segera dicoba.
  const bookings = [
    await book(dewi, 2, today.date, 7, 2, 'GSC-2MN8PA'),
    await book(rudi, 3, today.date, 12, 1, 'GSC-9QW3RT'),
    await book(sari, 2, today.date, 20, 1, 'GSC-5BV6ZE'),
  ]
  let mine = null
  for (const courtId of [1, 3, 2]) mine ??= await book(andi, courtId, today.date, today.hour + 1, 1, 'GSC-7K4M2Q')
  bookings.push(mine)

  // Tanggal lain di bulan ini yang window-nya sudah dibuka.
  const dates = monthDates(today.month).filter((d) => d !== today.date && opening(d) <= now)
  let cancelled = 0
  for (const who of employees.slice(PEOPLE.length)) {
    if (pick(10) < 3) continue
    const b = await book(who, 1 + pick(3), dates[pick(dates.length)], 7 + pick(13), 1 + pick(2))
    if (b && cancelled < 6 && b.cancel_until > clock.now()) {
      await cancelBooking(as(`${who.name} (${who.nik})`), { bookingId: b.id, employeeId: who.id })
      cancelled++
    } else bookings.push(b)
  }

  // Yang sudah lewat dicatat hadir, kecuali tiga terakhir sebelum hari ini: menunggu pemeriksaan No-Show.
  const past = bookings.filter((b) => b && b.checkin_to < now).sort((a, b) => a.starts_at - b.starts_at)
  const absent = new Set(past.filter((b) => b.date < today.date).slice(-3))
  for (const b of past) if (!absent.has(b)) await arrive(b)
  await clock.set(now)
  await sweep(petugas)
  return { employees: employees.length, bookings: bookings.filter(Boolean).length + cancelled + 2 }
}

const serverRunning = (port) => new Promise((done) => {
  const socket = connect({ port, host: '127.0.0.1' })
  socket.once('connect', () => { socket.destroy(); done(true) })
  socket.once('error', () => done(false))
})

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.GSC_MODE === 'production') { console.error('Data contoh tidak boleh dibuat di mode produksi.'); process.exit(1) }
  const online = Boolean(process.env.DATABASE_URL)
  if (online && process.env.GSC_RESET_DB !== 'yes') {
    console.error('DATABASE_URL terisi, jadi SEMUA data di database itu akan dihapus dan diganti data contoh.\nUlangi dengan GSC_RESET_DB=yes bila itu memang yang diinginkan.')
    process.exit(1)
  }
  if (!online && await serverRunning(Number(process.env.PORT ?? 3000))) {
    console.error('Aplikasi sedang berjalan. Hentikan dulu (Ctrl+C), lalu ulangi npm run seed.')
    process.exit(1)
  }
  const dir = resolve(process.env.GSC_DATA ?? 'data/db')
  if (!online) rmSync(dir, { recursive: true, force: true })
  const db = await openDatabase(dir, { reset: true })
  const result = await seedDemo(db)
  await db.close()
  console.log(`Data contoh dibuat ulang: ${result.employees} pegawai, ${result.bookings} booking.`)
}
