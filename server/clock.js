/** Jam server. Mode lokal boleh menggesernya ("jam simulasi"). Waktu tetap berjalan setelah digeser. */
export async function createClock(db, { allowSimulation = false } = {}) {
  const row = allowSimulation && (await db.one(`select value from settings where key = 'clock_offset'`))
  let offset = row ? Number(row.value) : 0
  return {
    allowSimulation,
    get simulated() { return offset !== 0 },
    now: () => new Date(Date.now() + offset),
    async set(instant) {
      if (!allowSimulation) throw new Error('Jam simulasi hanya tersedia di mode lokal')
      offset = instant ? instant.getTime() - Date.now() : 0
      await db.query(
        `insert into settings (key, value) values ('clock_offset', $1::jsonb)
         on conflict (key) do update set value = excluded.value`, [JSON.stringify(offset)])
    },
  }
}

/** Jam diam untuk tes dan pengisian data contoh. */
export function fixedClock(instant) {
  let t = instant
  return { allowSimulation: true, simulated: false, now: () => t, set: async (x) => { t = x } }
}
