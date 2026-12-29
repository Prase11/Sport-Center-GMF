import { isoWeekday } from './time.js'

/** Jadwal komunitas dan blokir admin yang menyentuh rentang tanggal. */
export async function loadClosures(q, from, to) {
  const community = await q.query(
    `select id, court_id, label, weekday, start_hour, end_hour,
            effective_from::text as effective_from, effective_to::text as effective_to
       from community_schedules
      where effective_from <= $2::date and (effective_to is null or effective_to >= $1::date)`, [from, to])
  const blocks = await q.query(
    `select id, court_id, start_hour, end_hour, reason,
            date_from::text as date_from, date_to::text as date_to
       from admin_blocks
      where lifted_at is null and date_from <= $2::date and date_to >= $1::date`, [from, to])
  return { community, blocks }
}

/** {type:'community'|'blocked', label} bila slot tertutup, selain itu null. */
export function closureAt({ community, blocks }, courtId, date, hour) {
  const block = blocks.find((b) =>
    (b.court_id === null || b.court_id === courtId) &&
    b.date_from <= date && date <= b.date_to && b.start_hour <= hour && hour < b.end_hour)
  if (block) return { type: 'blocked', label: block.reason }
  const weekday = isoWeekday(date)
  const c = community.find((x) =>
    x.court_id === courtId && x.weekday === weekday && x.start_hour <= hour && hour < x.end_hour &&
    x.effective_from <= date && (!x.effective_to || date <= x.effective_to))
  return c ? { type: 'community', label: c.label } : null
}
