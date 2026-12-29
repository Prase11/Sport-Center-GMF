// Aturan murni: tanpa database dan tanpa jam sistem.
import { HOUR, MINUTE, prevMonth, daysInMonth, wib } from './time.js'

export const windowNumber = (date, s) => (Number(date.slice(8, 10)) < s.window2StartDay ? 1 : 2)

/** Saat tanggal pemakaian `date` mulai bisa dipesan. */
export function windowOpenAt(date, s) {
  const month = date.slice(0, 7)
  if (windowNumber(date, s) === 2)
    return wib(`${month}-${String(s.window2StartDay).padStart(2, '0')}`, s.openHour)
  const prev = prevMonth(month)
  return wib(`${prev}-${daysInMonth(prev)}`, s.openHour)
}

export function bookingTimes(date, startHour, slots, s) {
  const startsAt = wib(date, startHour)
  const at = (ms) => new Date(startsAt.getTime() + ms)
  return {
    startsAt,
    endsAt: at(slots * HOUR),
    cancelUntil: at(-s.cancelHours * HOUR),
    checkinFrom: at(-s.checkinBefore * MINUTE),
    checkinTo: at(s.checkinAfter * MINUTE),
  }
}

/**
 * Kuota dinas = dasar% dibagi rata + sisanya menurut headcount, dibulatkan dengan
 * metode sisa terbesar. Dihitung dengan bilangan bulat agar tidak ada galat desimal.
 */
export function allocate(capacity, departments, basePercent) {
  const n = departments.length
  if (!n) return new Map()
  const total = departments.reduce((sum, d) => sum + d.headcount, 0)
  // Tanpa headcount sama sekali, bagian proporsional ikut dibagi rata.
  const weight = (d) => (total ? basePercent * total + (100 - basePercent) * d.headcount * n : 100)
  const divisor = total ? 100 * n * total : 100 * n
  const rows = departments.map((d) => {
    const exact = capacity * weight(d)
    return { id: d.id, code: d.code, slots: Math.floor(exact / divisor), rest: exact % divisor }
  })
  let left = capacity - rows.reduce((sum, r) => sum + r.slots, 0)
  const order = [...rows].sort((a, b) => b.rest - a.rest || (a.code < b.code ? -1 : 1))
  for (const r of order) if (left-- > 0) r.slots++
  return new Map(rows.map((r) => [r.id, r.slots]))
}
