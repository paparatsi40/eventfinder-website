// Checks the built site before it is deployed. Usage: node scripts/verify-dist.mjs [dir]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SALES_LINK } from '../src/lib/featured-config.ts';
import { MOVED_SLUGS } from '../src/lib/moved.ts';

const dist = process.argv[2] ?? 'dist';
const SITE = 'https://geteventfinder.com';
const problems = [];
const read = (f) => readFileSync(join(dist, f), 'utf8');

const pilot = ['el-centro', 'imperial', 'calexico', 'brawley', 'holtville', 'seeley'];
const required = [
  'index.html', '404.html', 'CNAME', 'robots.txt', 'sitemap.xml', 'og.png',
  'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest',
  'es/site.webmanifest', 'icon-maskable-192.png', 'icon-maskable-512.png', 'sw.js', 'offline.html', 'es/offline.html',
  'fonts/anton.woff2', 'fonts/inter.woff2', 'fonts/anton-LICENSE.txt', 'fonts/inter-LICENSE.txt',
  // GitHub Pages serves name.html at both /name and /name.html.
  'privacy.html', 'terms.html', 'delete-account.html', 'community-guidelines.html',
  'e/index.html', 'post-your-event/index.html', 'my-events/index.html', 'admin/index.html', 'flyer-maker/index.html', 'events-template.csv', 'events.json', 'elsewhere.json',
  ...pilot.map((c) => `${c}/index.html`),
  'es/index.html', 'es/404.html', 'es/privacy.html', 'es/terms.html', 'es/delete-account.html', 'es/community-guidelines.html', 'es/events.json',
  ...['e', 'post-your-event', 'my-events', 'admin', 'flyer-maker'].map((p) => `es/${p}/index.html`),
];
// While featured places are not sold, there is nothing to buy anywhere.
const shop = ['', 'es/'].flatMap((l) => ['', 'thanks/', 'help/'].map((p) => `${l}feature/${p}index.html`));
if (SALES_LINK) required.push(...shop);
for (const f of required) if (!existsSync(join(dist, f))) problems.push(`missing ${f}`);
// A folder with the same name would turn /privacy into a redirect to /privacy/.
for (const d of ['privacy', 'terms', 'delete-account', 'community-guidelines'])
  if (existsSync(join(dist, d))) problems.push(`folder ${d}/ collides with ${d}.html`);
if (problems.length === 0) {
  if (read('CNAME').trim() !== 'geteventfinder.com') problems.push('wrong CNAME');
}

const files = readdirSync(dist, { recursive: true })
  .map((f) => String(f).replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.html'))
  .sort();
const toPath = (f) => '/' + f.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
if (!SALES_LINK) for (const f of files) {
  if (shop.includes(f) || /\/feature\/|buy\.stripe\.com/.test(read(f))) problems.push(`${toPath(f)}: sells featured places, and they are not on sale`);
}
const indexable = [];
const hidden = [];
const redirects = [];
for (const f of files) {
  const html = read(f);
  const path = toPath(f);
  const target = html.match(/<meta http-equiv="refresh" content="0;url=([^"]+)"/)?.[1];
  if (target) {
    redirects.push(`${path} -> ${target}`);
    if (!/^(\/\?q=|(\/es)?\/e\/\?id=)/.test(target) && !existsSync(join(dist, target, 'index.html'))) problems.push(`${path}: redirects to nothing`);
    continue;
  }
  (/<meta name="robots" content="noindex"/.test(html) ? hidden : indexable).push(path);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical && canonical !== SITE + path) problems.push(`${path}: canonical is ${canonical}`);
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try { JSON.parse(json); } catch { problems.push(`${path}: invalid JSON-LD`); }
  }
}

for (const p of ['/404', '/offline', '/e/', '/my-events/', '/admin/'].flatMap((x) => [x, `/es${x}`]))
  if (!hidden.includes(p)) problems.push(`${p}: must be noindex`);
for (const f of readdirSync(join(dist, '_astro')))
  if (f.endsWith('.js') && read(`_astro/${f}`).includes('demo-eventfinder')) problems.push(`${f}: built for the emulators`);

// Installing the website: each language has its manifest, and every file that it names is there.
for (const [f, start] of [['site.webmanifest', '/'], ['es/site.webmanifest', '/es/']]) {
  const m = JSON.parse(read(f));
  if (m.start_url !== start || m.id !== '/' || m.scope !== '/' || m.display !== 'standalone' || !m.name || !m.short_name) problems.push(`${f}: wrong`);
  const icons = [...m.icons, ...m.shortcuts.flatMap((s) => s.icons)];
  for (const { src } of icons) if (!existsSync(join(dist, src))) problems.push(`${f}: ${src} is missing`);
  for (const purpose of ['any', 'maskable']) for (const size of ['192x192', '512x512'])
    if (!m.icons.some((i) => i.purpose === purpose && i.sizes === size)) problems.push(`${f}: no ${purpose} icon of ${size}`);
  for (const { url } of m.shortcuts) if (!existsSync(join(dist, url.replace(/\?.*/, ''), 'index.html'))) problems.push(`${f}: ${url} is missing`);
}
if (read('sw.js').includes('__VERSION__')) problems.push('sw.js: no version');
for (const [, f] of read('index.html').matchAll(/rel="apple-touch-startup-image"[^>]*href="([^"]+)"/g)) if (!existsSync(join(dist, f))) problems.push(`${f} is missing`);

// The old addresses of events that were joined to another one: a page, or a redirect.
const moved = MOVED_SLUGS.flatMap(({ slug }) => [`event/${slug}`, `es/event/${slug}`]);
for (const x of moved) if (!existsSync(join(dist, x, 'index.html'))) problems.push(`/${x}/: missing`);
const others = redirects.filter((x) => !moved.some((m) => x.startsWith(`/${m}/ `)));
if (others.length !== pilot.length) problems.push(`expected ${pilot.length} redirects of cities, found ${others.length}`);
for (const f of files) {
  if (/fonts\.(googleapis|gstatic)\.com/.test(read(f))) problems.push(`${toPath(f)}: asks Google for fonts`);
}
// Every page has its pair: the same rules for search engines, and each one names both.
const pairOf = (p) => (p === '/es/' || p.startsWith('/es/') ? p.slice(3) : `/es${p}`);
for (const [list, name] of [[indexable, 'indexable'], [hidden, 'noindex']])
  for (const p of list) if (!list.includes(pairOf(p))) problems.push(`${p}: ${pairOf(p)} is not ${name} too`);
for (const f of files) {
  const [html, path] = [read(f), toPath(f)];
  if (html.includes('http-equiv="refresh"')) continue;
  const spanish = path.startsWith('/es/');
  if (!html.includes(`<html lang="${spanish ? 'es' : 'en'}"`)) problems.push(`${path}: wrong lang`);
  const english = spanish ? path.slice(3) : path;
  const wanted = /rel="canonical"/.test(html) ? `en ${SITE}${english}|es ${SITE}/es${english}|x-default ${SITE}${english}` : '';
  const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`).join('|');
  if (alternates !== wanted) problems.push(`${path}: hreflang is ${alternates}`);
  // Links of a Spanish page stay in Spanish, except the ones that change the language.
  if (spanish) for (const [tag, href] of html.matchAll(/<a\b[^>]*href="(\/[^"]*)"[^>]*>/g)) {
    if (!href.startsWith('/es/') && !tag.includes('data-language') && !tag.includes('download')) problems.push(`${path}: links to ${href}`);
  }
}
// What leaves the website opens in another tab, and does not say where the person comes from. The rest stays.
for (const f of files) for (const [tag] of read(f).matchAll(/<a\b[^>]*>/g)) {
  const leaves = /\shref="https?:/.test(tag) && !tag.includes(`href="${SITE}`);
  const marked = /\starget="_blank"/.test(tag) && /\srel="[^"]*\bnoopener noreferrer\b/.test(tag);
  if (leaves !== marked && !tag.includes('id="pay"')) problems.push(`${toPath(f)}: ${leaves ? 'leaves in the same tab' : 'stays in another tab'}: ${tag}`);
}
if (!indexable.includes('/flyer-maker/')) problems.push('/flyer-maker/: must be indexable');
const fontNames = readdirSync(join(dist, 'fonts')).filter((f) => f.endsWith('.woff2')).map((f) => f.replace('.woff2', ''));
for (const f of fontNames) if (!existsSync(join(dist, `fonts/${f}-LICENSE.txt`))) problems.push(`font ${f} without its license`);
// The map library must not be part of any page's first load.
for (const f of files) {
  const loaded = [...read(f).matchAll(/(?:href|src)="\/(_astro\/[^"]+)"/g)].map((m) => read(m[1]));
  if (loaded.some((x) => x.includes('.leaflet-pane') || x.includes('markerClusterGroup='))) {
    problems.push(`${toPath(f)}: loads the map at once`);
  }
}
try {
  for (const f of ['events.json', 'es/events.json']) if (!Array.isArray(JSON.parse(read(f)))) problems.push(`${f} is not a list`);
} catch { problems.push('events.json is not valid'); }

const listed = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(SITE, ''));
for (const p of indexable) if (!listed.includes(p)) problems.push(`${p}: indexable but not in the sitemap`);
for (const p of listed) if (!indexable.includes(p)) problems.push(`${p}: in the sitemap but not indexable`);

console.log(`Indexable (${indexable.length}):\n  ${indexable.join('\n  ')}`);
console.log(`Noindex (${hidden.length}):\n  ${hidden.join('\n  ')}`);
console.log(`Redirects (${redirects.length}):\n  ${redirects.join('\n  ')}`);
if (problems.length > 0) {
  console.error(`Problems:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('OK');
