// Semua perhitungan memakai WIB (UTC+7). Indonesia tidak mengenal daylight saving.
const OFFSET = 7 * 3600_000
export const MINUTE = 60_000
export const HOUR = 3600_000

const pad = (n) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' + jam WIB menjadi Date. Jam 24 berarti tengah malam berikutnya. */
export function wib(date, hour = 0, minute = 0) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - OFFSET + hour * HOUR + minute * MINUTE)
}

export function wibParts(instant) {
  const iso = new Date(instant.getTime() + OFFSET).toISOString()
  return {
    date: iso.slice(0, 10),
    month: iso.slice(0, 7),
    day: Number(iso.slice(8, 10)),
    hour: Number(iso.slice(11, 13)),
    minute: Number(iso.slice(14, 16)),
  }
}

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const t = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value
}
export const isMonth = (value) => typeof value === 'string' && isDate(`${value}-01`)

export function addDays(date, n) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10)
}

export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + n
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}
export const nextMonth = (month) => addMonths(month, 1)
export const prevMonth = (month) => addMonths(month, -1)

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
export function monthDates(month) {
  return Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${pad(i + 1)}`)
}

/** 1 = Senin ... 7 = Minggu */
export function isoWeekday(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7
}
