// The service worker. It only changes when its code, a font or an icon does: never because the
// website was built again.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { APIRoute } from 'astro';
import code from '../lib/service-worker.js?raw';
import { SERVICE_WORKER_ENABLED } from '../lib/site.ts';

/** Takes the place of the service worker, and leaves nothing behind. */
const REMOVAL = `addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) await caches.delete(name);
      await registration.unregister();
    })(),
  );
});
`;

function version(): string {
  const hash = createHash('sha256');
  const files = readdirSync('public', { recursive: true }).map((f) => String(f).replaceAll('\\', '/'));
  for (const f of files.filter((f) => /\.(woff2|png|svg|ico)$/.test(f) && f !== 'og.png').sort()) hash.update(f).update(readFileSync(`public/${f}`));
  return hash.digest('hex').slice(0, 10);
}

export const GET: APIRoute = () =>
  new Response(SERVICE_WORKER_ENABLED ? code.replace('__VERSION__', version()) : REMOVAL, {
    headers: { 'Content-Type': 'text/javascript' },
  });
