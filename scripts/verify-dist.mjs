// Checks the built site before it is deployed. Usage: node scripts/verify-dist.mjs [dir]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const SITE = 'https://geteventfinder.com';
const problems = [];
const read = (f) => readFileSync(join(dist, f), 'utf8');

const pilot = ['el-centro', 'imperial', 'calexico', 'brawley', 'holtville', 'seeley'];
const required = [
  'index.html', '404.html', 'CNAME', 'robots.txt', 'sitemap.xml', 'og.png',
  'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest',
  'fonts/anton.woff2', 'fonts/inter.woff2', 'fonts/anton-LICENSE.txt', 'fonts/inter-LICENSE.txt',
  // GitHub Pages serves name.html at both /name and /name.html.
  'privacy.html', 'terms.html', 'delete-account.html',
  'e/index.html', 'post-your-event/index.html', 'my-events/index.html', 'admin/index.html', 'flyer-maker/index.html', 'events-template.csv', 'events.json', 'elsewhere.json',
  ...pilot.map((c) => `${c}/index.html`),
];
for (const f of required) if (!existsSync(join(dist, f))) problems.push(`missing ${f}`);
// A folder with the same name would turn /privacy into a redirect to /privacy/.
for (const d of ['privacy', 'terms', 'delete-account'])
  if (existsSync(join(dist, d))) problems.push(`folder ${d}/ collides with ${d}.html`);
if (problems.length === 0) {
  if (read('CNAME').trim() !== 'geteventfinder.com') problems.push('wrong CNAME');
}

const files = readdirSync(dist, { recursive: true })
  .map((f) => String(f).replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.html'))
  .sort();
const toPath = (f) => '/' + f.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
const indexable = [];
const hidden = [];
const redirects = [];
for (const f of files) {
  const html = read(f);
  const path = toPath(f);
  const target = html.match(/<meta http-equiv="refresh" content="0;url=([^"]+)"/)?.[1];
  if (target) {
    redirects.push(`${path} -> ${target}`);
    if (!target.startsWith('/?q=') && !existsSync(join(dist, target, 'index.html'))) problems.push(`${path}: redirects to nothing`);
    continue;
  }
  (/<meta name="robots" content="noindex"/.test(html) ? hidden : indexable).push(path);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical && canonical !== SITE + path) problems.push(`${path}: canonical is ${canonical}`);
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try { JSON.parse(json); } catch { problems.push(`${path}: invalid JSON-LD`); }
  }
}

for (const p of ['/404', '/e/', '/my-events/', '/admin/'])
  if (!hidden.includes(p)) problems.push(`${p}: must be noindex`);
for (const f of readdirSync(join(dist, '_astro')))
  if (f.endsWith('.js') && read(`_astro/${f}`).includes('demo-eventfinder')) problems.push(`${f}: built for the emulators`);

if (redirects.length !== pilot.length) problems.push(`expected ${pilot.length} redirects, found ${redirects.length}`);
for (const f of files) {
  if (/fonts\.(googleapis|gstatic)\.com/.test(read(f))) problems.push(`${toPath(f)}: asks Google for fonts`);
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
  if (!Array.isArray(JSON.parse(read('events.json')))) problems.push('events.json is not a list');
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
