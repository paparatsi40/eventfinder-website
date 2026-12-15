import type { APIRoute } from 'astro';
import { eventPath, isIndexable } from '../lib/events.ts';
import { BUILD_TIME, loadEvents } from '../lib/load-events.ts';
import { CITIES, SITE_URL } from '../lib/site.ts';

// Must list exactly the pages built without noindex; scripts/verify-dist.mjs checks it.
export const GET: APIRoute = async () => {
  const events = await loadEvents();
  const paths = [
    '/',
    ...CITIES.filter((c) => events.some((e) => e.citySlug === c.slug && isIndexable(e, BUILD_TIME))).map(
      (c) => `/${c.slug}/`,
    ),
    ...events.filter((e) => isIndexable(e, BUILD_TIME)).map(eventPath),
    '/post-your-event/',
    '/privacy',
    '/terms',
    '/delete-account',
  ];
  const urls = paths.map((p) => `  <url><loc>${SITE_URL}${p}</loc></url>`).join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
