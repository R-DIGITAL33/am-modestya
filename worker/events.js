export const count = (env, type) =>
  env.DB.prepare('INSERT INTO events (day, type, count) VALUES (?1, ?2, 1) ON CONFLICT (day, type) DO UPDATE SET count = count + 1')
    .bind(new Date().toISOString().slice(0, 10), type)
    .run()
    .catch((e) => console.error(e)); // une statistique ne doit jamais bloquer une vente
