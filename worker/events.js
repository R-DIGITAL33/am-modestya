export const count = (env, type) =>
  env.DB.prepare('INSERT INTO events (day, type, count) VALUES (?1, ?2, 1) ON CONFLICT (day, type) DO UPDATE SET count = count + 1')
    .bind(new Date().toISOString().slice(0, 10), type)
    .run()
    .catch((e) => console.error(e)); // une statistique ne doit jamais bloquer une vente

// Une visite est « en direct » tant qu'elle se signale : toutes les 30 secondes.
export const ping = (env, id) =>
  env.DB.prepare('INSERT INTO live (id, seen_at) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET seen_at = ?2').bind(id, Date.now()).run();

export async function liveCount(env) {
  await env.DB.prepare('DELETE FROM live WHERE seen_at < ?1').bind(Date.now() - 70_000).run();
  return (await env.DB.prepare('SELECT COUNT(*) AS n FROM live').first()).n;
}
