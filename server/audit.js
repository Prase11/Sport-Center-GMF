export async function audit(q, ctx, action, entityType, entityId, before = null, after = null) {
  await q.query(
    `insert into audit_log (at, actor, action, entity_type, entity_id, before, after)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
    [ctx.clock.now(), ctx.actor ?? 'Sistem', action, entityType, String(entityId),
      before && JSON.stringify(before), after && JSON.stringify(after)])
}
