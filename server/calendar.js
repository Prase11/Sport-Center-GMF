import { closureAt, loadClosures } from './availability.js'
import { windowNumber, windowOpenAt } from './rules.js'
import { getSettings } from './settings.js'
import { addDays, wib } from './time.js'

/** Ketersediaan per tanggal, lapangan, dan jam. Kode dan status booking hanya bila showBooker. */
export async function calendar(ctx, from, to, { employeeId = null, showBooker = false } = {}) {
  const q = ctx.db
  const s = await getSettings(q)
  const now = ctx.clock.now()
  const courts = await q.query(`select id, name, short_name, sports from courts where active order by id`)
  const closures = await loadClosures(q, from, to)
  const taken = await q.query(
    `select bs.court_id, bs.usage_date::text as date, bs.hour, b.id as booking_id, b.code, b.employee_id, b.status, b.sport,
            e.full_name, e.nik, d.code as department
       from booking_slots bs join bookings b on b.id = bs.booking_id
       join employees e on e.id = b.employee_id join departments d on d.id = b.department_id
      where bs.active and bs.usage_date between $1::date and $2::date`, [from, to])
  const byKey = new Map(taken.map((t) => [`${t.date}|${t.court_id}|${t.hour}`, t]))

  const slotAt = (court, date, hour, opensAt) => {
    const t = byKey.get(`${date}|${court.id}|${hour}`)
    if (t) return {
      hour,
      state: 'booked',
      ...(t.employee_id === employeeId && { mine: true }),
      booker: t.full_name, nik: t.nik, department: t.department, sport: t.sport,
      ...(showBooker && { code: t.code, bookingId: t.booking_id, status: t.status }),
    }
    const closed = closureAt(closures, court.id, date, hour)
    if (closed) return { hour, state: closed.type, label: closed.type === 'blocked' && !showBooker ? 'Ditutup' : closed.label }
    if (now >= wib(date, hour)) return { hour, state: 'past' }
    return { hour, state: now < opensAt ? 'not_open' : 'available' }
  }

  const days = []
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const opensAt = windowOpenAt(date, s)
    days.push({
      date, window: windowNumber(date, s), opensAt, open: now >= opensAt,
      courts: courts.map((court) => ({
        courtId: court.id,
        slots: Array.from({ length: s.operatingEnd - s.operatingStart },
          (_, i) => slotAt(court, date, s.operatingStart + i, opensAt)),
      })),
    })
  }
  return { courts, days }
}
