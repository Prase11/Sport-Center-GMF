import writeExcelFile from 'write-excel-file/node'
import { BOOKING_SELECT } from './bookings.js'
import { capacityByCourt, quotaFor } from './quota.js'
import { getSettings } from './settings.js'

export const STATUS_LABEL = {
  confirmed: 'Waiting', checked_in: 'Sudah check-in', cancelled_user: 'Dibatalkan pegawai',
  cancelled_admin: 'Dibatalkan admin', review: 'Perlu diperiksa', no_show: 'No-Show', excused: 'Dibebaskan',
}

export async function listBookings(q, { from, to, status, search }) {
  const params = [from, to]
  let where = `b.usage_date between $1::date and $2::date`
  if (status?.length) { params.push(status); where += ` and b.status = any($${params.length})` }
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`)
    const p = `$${params.length}`
    where += ` and (b.code ilike ${p} or e.full_name ilike ${p} or e.nik ilike ${p} or d.code ilike ${p})`
  }
  return q.query(`${BOOKING_SELECT} where ${where} order by b.starts_at, b.court_id limit 2000`, params)
}

const percent = (a, b) => (b ? Math.round((a / b) * 100) : null)

export async function monthReport(q, month) {
  const s = await getSettings(q)
  const quota = await quotaFor(q, month, s)
  const counts = Object.fromEntries(Object.keys(STATUS_LABEL).map((k) => [k, 0]))
  // Reschedule bukan pembatalan: booking lama yang punya pengganti tidak dihitung.
  for (const r of await q.query(
    `select status, count(*)::int as n from bookings where month = $1 and replaced_by is null group by status`, [month]))
    counts[r.status] = r.n
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const finished = counts.checked_in + counts.no_show + counts.review + counts.excused
  const capacities = await capacityByCourt(q, month, s)
  const used = await q.query(
    `select court_id, hour, count(*)::int as n from booking_slots
      where active and to_char(usage_date, 'YYYY-MM') = $1 group by court_id, hour`, [month])
  const sum = (rows) => rows.reduce((a, r) => a + r.n, 0)
  const courts = await q.query(`select id, name, short_name from courts order by id`)
  return {
    month, quota, counts, total,
    bookedSlots: sum(used),
    rates: {
      utilization: percent(sum(used), quota.capacity),
      checkIn: percent(counts.checked_in, finished),
      cancellation: percent(counts.cancelled_user + counts.cancelled_admin, total),
      noShow: percent(counts.no_show, finished),
    },
    byCourt: courts.filter((c) => capacities.has(c.id)).map((c) => {
      const booked = sum(used.filter((u) => u.court_id === c.id))
      const capacity = capacities.get(c.id)
      return { id: c.id, name: c.name, booked, capacity, rate: percent(booked, capacity) }
    }),
    byHour: Array.from({ length: s.operatingEnd - s.operatingStart }, (_, i) => {
      const hour = s.operatingStart + i
      return { hour, booked: sum(used.filter((u) => u.hour === hour)) }
    }),
  }
}

const hour = (h) => `${String(h).padStart(2, '0')}.00`
const header = (labels) => labels.map((value) => ({ value, fontWeight: 'bold', backgroundColor: '#E0EEF5' }))
// Sel selalu bertipe teks, jadi nama yang diawali "=" tidak dijalankan sebagai rumus.
const str = (value) => ({ type: String, value: value == null ? '' : String(value) })
const num = (value) => ({ type: Number, value })

export async function exportExcel(q, month) {
  const { quota, byCourt } = await monthReport(q, month)
  const bookings = await q.query(`${BOOKING_SELECT} where b.month = $1 order by b.starts_at, b.court_id`, [month])
  return writeExcelFile([
    {
      sheet: 'Booking',
      columns: [14, 12, 24, 9, 24, 14, 12, 14, 20, 24, 34].map((width) => ({ width })),
      data: [
        header(['Kode', 'ID pegawai', 'Pemesan', 'Dinas', 'Lapangan', 'Olahraga', 'Tanggal', 'Jam', 'Status', 'Yang hadir', 'Keterangan']),
        ...bookings.map((b) => [b.code, b.nik, b.employee_name, b.department, b.court, b.sport, b.date,
          `${hour(b.start_hour)}–${hour(b.end_hour)}`, STATUS_LABEL[b.status], b.attendee_name,
          b.review_reason ?? b.close_reason].map(str)),
      ],
    },
    {
      sheet: 'Kuota dinas',
      columns: [10, 26, 12, 12, 12, 12].map((width) => ({ width })),
      data: [
        header(['Dinas', 'Nama', 'Headcount', 'Alokasi', 'Terpakai', 'Sisa']),
        ...quota.departments.map((d) =>
          [str(d.code), str(d.name), num(d.headcount), num(d.allocated), num(d.consumed), num(d.allocated - d.consumed)]),
      ],
    },
    {
      sheet: 'Utilisasi lapangan',
      columns: [26, 14, 14].map((width) => ({ width })),
      data: [header(['Lapangan', 'Slot terpesan', 'Kapasitas']), ...byCourt.map((c) => [str(c.name), num(c.booked), num(c.capacity)])],
    },
  ]).toBuffer()
}
