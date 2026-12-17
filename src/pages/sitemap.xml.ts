import type { APIRoute } from 'astro';
import { LANGS, localPath } from '../i18n/index.ts';
import { eventPath, isIndexable } from '../lib/events.ts';
import { SALES_LINK } from '../lib/featured-config.ts';
import { BUILD_TIME, loadEvents } from '../lib/load-events.ts';
import { upcomingCities } from '../lib/cities.ts';
import { SITE_URL } from '../lib/site.ts';

// Must list exactly the pages built without noindex; scripts/verify-dist.mjs checks it.
export const GET: APIRoute = async () => {
  const events = await loadEvents();
  const paths = [
    '/',
    ...upcomingCities(events, BUILD_TIME).filter((c) => c.indexable).map((c) => `/${c.slug}/`),
    ...events.filter((e) => isIndexable(e, BUILD_TIME)).map(eventPath),
    '/post-your-event/',
    '/flyer-maker/',
    ...(SALES_LINK ? ['/feature/help/'] : []),
    '/privacy',
    '/terms',
    '/community-guidelines',
    '/delete-account',
  ];
  // Each page in both languages; each one names both, as Google asks for.
  const links = (p: string) =>
    [...LANGS.map((l) => [l, localPath(p, l)]), ['x-default', p]]
      .map(([l, href]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}${href}"/>`).join('');
  const urls = LANGS.flatMap((lang) =>
    paths.map((p) => `  <url><loc>${SITE_URL}${localPath(p, lang)}</loc>${links(p)}</url>`),
  ).join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
