// Lors de la mise en ligne par Cloudflare (branche main), la base est mise à jour avant le nouveau code.
// En cas d'échec, la mise en ligne s'arrête et l'ancien site reste en place. En local, ne fait rien.
import { execFileSync } from 'node:child_process';

if (process.env.WORKERS_CI === '1' && process.env.WORKERS_CI_BRANCH === 'main') {
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote'], { stdio: 'inherit', env: { ...process.env, CI: '1' } });
}
