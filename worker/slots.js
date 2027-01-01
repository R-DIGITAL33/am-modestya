// Créneaux de retrait à Bordeaux. Les dates sont en heure de Paris, « AAAA-MM-JJTHH:MM ».
export const parisNow = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).slice(0, 16).replace(' ', 'T');

// Un créneau reste proposé jusqu'à son heure de fin.
export const NOT_OVER = "substr(starts_at, 1, 11) || COALESCE(ends_at, substr(starts_at, 12))";

// Une commande annulée libère sa place.
export const TAKEN = "(SELECT COUNT(*) FROM orders o WHERE o.slot_id = slots.id AND o.status != 'cancelled')";

export async function openSlots(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, starts_at, ends_at, capacity - ${TAKEN} AS left FROM slots WHERE open = 1 AND ${NOT_OVER} > ?1 ORDER BY starts_at LIMIT 200`
  ).bind(parisNow()).all();
  return results.filter((s) => s.left > 0);
}
