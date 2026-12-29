const DAY = 86_400_000
const toDate = (date) => new Date(`${date}T00:00:00Z`)
const fmt = (options, timeZone = 'UTC') => new Intl.DateTimeFormat('id-ID', { timeZone, ...options })
const cap = (s) => s[0].toUpperCase() + s.slice(1)

const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
export const WEEKDAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']

// Tanggal 'YYYY-MM-DD'
export const longDate = (d) => cap(fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(toDate(d)))
export const dayMonth = (d) => fmt({ day: 'numeric', month: 'short' }).format(toDate(d))
export const shortDate = (d) => `${SHORT_DAYS[toDate(d).getUTCDay()]}, ${dayMonth(d)}`
export const dayChip = (d) => `${SHORT_DAYS[toDate(d).getUTCDay()]} ${Number(d.slice(8))}`
export const monthName = (m) => fmt({ month: 'long' }).format(toDate(`${m}-01`))
export const monthYear = (m) => cap(fmt({ month: 'long', year: 'numeric' }).format(toDate(`${m}-01`)))
export const addDays = (d, n) => new Date(toDate(d).getTime() + n * DAY).toISOString().slice(0, 10)
export const mondayOf = (d) => addDays(d, -((toDate(d).getUTCDay() + 6) % 7))
export const lastDay = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate()
export function shiftMonth(m, n) {
  return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)).toISOString().slice(0, 7)
}

// Waktu (instan) selalu ditampilkan dalam WIB
export const wibDate = (t) => new Date(new Date(t).getTime() + 7 * 3600_000).toISOString().slice(0, 10)
export const clockTime = (t) => new Date(new Date(t).getTime() + 7 * 3600_000).toISOString().slice(11, 16).replace(':', '.')
export const dateTime = (t) => `${dayMonth(wibDate(t))} ${wibDate(t).slice(0, 4)}, ${clockTime(t)}`
export const longDateTime = (t) => {
  const d = toDate(wibDate(t))
  return `${cap(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(d))} pukul ${clockTime(t)}`
}

export const hour = (h) => `${String(h).padStart(2, '0')}.00`
export const hours = (a, b) => `${hour(a)}–${hour(b)}`
export const number = (n) => new Intl.NumberFormat('id-ID').format(n)
export const shortName = (name) => {
  const [first, ...rest] = name.split(' ')
  return rest.length ? `${first} ${rest.at(-1)[0]}.` : first
}
export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const days = Math.floor(s / 86400)
  const two = (n) => String(n).padStart(2, '0')
  return `${days ? `${days} hari ` : ''}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

export const sportsOf = (text = '') => text.split(',').map((x) => x.trim()).filter(Boolean)

export const STATUS = {
  // Satu-satunya daftar nama status; server/reports.js memakai kata yang sama untuk Excel.
  confirmed: ['Waiting', 'wait'], checked_in: ['Sudah check-in', 'ok'], cancelled_user: ['Dibatalkan pegawai', 'off'],
  cancelled_admin: ['Dibatalkan admin', 'off'], review: ['Perlu diperiksa', 'warn'], no_show: ['No-Show', 'bad'], excused: ['Dibebaskan', 'off'],
}
