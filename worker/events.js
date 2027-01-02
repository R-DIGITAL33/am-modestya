export const count = (env, type) =>
  env.DB.prepare('INSERT INTO events (day, type, count) VALUES (?1, ?2, 1) ON CONFLICT (day, type) DO UPDATE SET count = count + 1')
    .bind(new Date().toISOString().slice(0, 10), type)
    .run()
    .catch((e) => console.error(e)); // une statistique ne doit jamais bloquer une vente

// Une visite est « en direct » tant qu'elle se signale : toutes les 30 secondes.
export const ping = (env, id, place) =>
  env.DB.prepare('INSERT INTO live (id, seen_at, place) VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET seen_at = ?2, place = ?3').bind(id, Date.now(), place).run();

// { site, rebours } : les personnes sur la boutique et sur la page du compte à rebours.
export async function liveCount(env) {
  await env.DB.prepare('DELETE FROM live WHERE seen_at < ?1').bind(Date.now() - 70_000).run();
  const { results } = await env.DB.prepare('SELECT place, COUNT(*) AS n FROM live GROUP BY place').all();
  const n = (place) => results.find((r) => r.place === place)?.n ?? 0;
  return { site: n('site'), rebours: n('rebours') };
}
