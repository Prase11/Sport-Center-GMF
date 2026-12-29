// Data dasar dari PRD dan Rangkuman Aturan Booking. Headcount masih harus diverifikasi HC.
export const DEPARTMENTS = [
  ['TL', 1074], ['TJ', 910], ['TPB', 617], ['TC', 384], ['TM', 370], ['TQ', 248], ['TV', 226], ['TN', 201],
  ['TF', 193], ['TR', 191], ['TE', 163], ['TH', 124], ['TP', 77], ['TZ', 77], ['TD', 74], ['TU', 68],
  ['TA', 51, 'Dinas TA (termasuk DFR)'], ['TS', 24], ['TI', 22], ['TX', 19],
]
const COURTS = [
  ['Multifunction Court 1', 'Court 1', 'Futsal, Basketball'],
  ['Multifunction Court 2', 'Court 2', 'Tennis, Volleyball'],
  ['Mini Soccer Court', 'Mini Soccer', 'Mini Soccer'],
]
// [lapangan, label, hari (1 = Senin), mulai, selesai]
const COMMUNITY = [
  [1, 'Futsal', 3, 16, 19], [1, 'Basketball', 5, 17, 20],
  [2, 'Tennis', 1, 17, 20], [2, 'Volleyball', 5, 16, 19], [3, 'Mini Soccer', 5, 17, 20],
]

export async function seedBase(db) {
  for (const [code, headcount, name = `Dinas ${code}`] of DEPARTMENTS)
    await db.query(`insert into departments (code, name, headcount) values ($1,$2,$3)`, [code, name, headcount])
  for (const c of COURTS) await db.query(`insert into courts (name, short_name, sports) values ($1,$2,$3)`, c)
  for (const c of COMMUNITY)
    await db.query(
      `insert into community_schedules (court_id, label, weekday, start_hour, end_hour, effective_from)
       values ($1,$2,$3,$4,$5,'2026-01-01')`, c)
}
