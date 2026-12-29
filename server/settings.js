import { invalid } from './errors.js'

// key: [nilai awal, min, maks, label]
export const SETTING_DEFS = {
  openHour: [8, 0, 23, 'Jam buka window (WIB)'],
  window2StartDay: [15, 2, 28, 'Tanggal mulai Window 2'],
  operatingStart: [7, 0, 23, 'Jam operasional mulai'],
  operatingEnd: [21, 1, 24, 'Jam operasional selesai'],
  basePercent: [30, 0, 100, 'Kuota dasar dibagi rata (%)'],
  maxSlots: [2, 1, 14, 'Durasi maksimum booking (jam)'],
  cancelHours: [24, 0, 168, 'Tenggat pembatalan sebelum mulai (jam)'],
  checkinBefore: [15, 0, 120, 'Check-in dibuka sebelum mulai (menit)'],
  checkinAfter: [15, 0, 120, 'Toleransi check-in setelah mulai (menit)'],
  freezeMonths: [1, 1, 12, 'Lama pembekuan No-Show (bulan)'],
}

export const DEFAULTS = Object.fromEntries(Object.entries(SETTING_DEFS).map(([k, d]) => [k, d[0]]))

export async function getSettings(q) {
  const rows = await q.query(`select key, value from settings`)
  const out = { ...DEFAULTS }
  for (const r of rows) if (r.key in out) out[r.key] = Number(r.value)
  return out
}

export async function saveSettings(q, changes) {
  const next = { ...(await getSettings(q)) }
  for (const [key, value] of Object.entries(changes)) {
    const def = SETTING_DEFS[key]
    if (!def) throw invalid(`Pengaturan "${key}" tidak dikenal`)
    if (!Number.isInteger(value) || value < def[1] || value > def[2])
      throw invalid(`${def[3]} harus bilangan bulat ${def[1]}–${def[2]}`)
    next[key] = value
  }
  if (next.operatingEnd <= next.operatingStart)
    throw invalid('Jam operasional selesai harus setelah jam mulai')
  for (const key of Object.keys(changes))
    await q.query(
      `insert into settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = excluded.value`, [key, JSON.stringify(next[key])])
  return next
}
