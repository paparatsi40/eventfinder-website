// Checks the built site before it is deployed. Usage: node scripts/verify-dist.mjs [dir]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const SITE = 'https://geteventfinder.com';
const problems = [];
const read = (f) => readFileSync(join(dist, f), 'utf8');

const cities = ['el-centro', 'imperial', 'calexico', 'brawley', 'holtville', 'seeley'];
const required = [
  'index.html', '404.html', 'CNAME', 'robots.txt', 'sitemap.xml', 'og.png',
  // GitHub Pages serves name.html at both /name and /name.html.
  'privacy.html', 'terms.html', 'delete-account.html',
  'e/index.html', 'post-your-event/index.html',
  ...cities.map((c) => `${c}/index.html`),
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
for (const f of files) {
  const html = read(f);
  const path = toPath(f);
  (/<meta name="robots" content="noindex"/.test(html) ? hidden : indexable).push(path);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical && canonical !== SITE + path) problems.push(`${path}: canonical is ${canonical}`);
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try { JSON.parse(json); } catch { problems.push(`${path}: invalid JSON-LD`); }
  }
}

const listed = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(SITE, ''));
for (const p of indexable) if (!listed.includes(p)) problems.push(`${p}: indexable but not in the sitemap`);
for (const p of listed) if (!indexable.includes(p)) problems.push(`${p}: in the sitemap but not indexable`);

console.log(`Indexable (${indexable.length}):\n  ${indexable.join('\n  ')}`);
console.log(`Noindex (${hidden.length}):\n  ${hidden.join('\n  ')}`);
if (problems.length > 0) {
  console.error(`Problems:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('OK');
