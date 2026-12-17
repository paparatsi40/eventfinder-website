// Makes public/cities/*.json: every town of the countries where EventFinder works, with its center,
// so that people can choose a city, with or without events, and nobody else learns which one.
// Usage: node scripts/make-places.mjs cities500.txt admin1CodesASCII.txt
// Data: GeoNames (https://download.geonames.org/export/dump/), CC BY 4.0. Again after opening a country.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ACTIVE_COUNTRIES } from '../src/lib/countries.ts';
import { regionOf } from '../src/lib/regions.ts';

/** Parts of a city, and places where nobody lives any more. */
const LEFT_OUT = ['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH', 'PPLF'];
/** Regions that GeoNames calls another way. */
const REGIONS = {
  'AR.07': 'CABA', 'CL.04': 'La Araucanía', 'CL.12': 'Región Metropolitana', 'DO.34': 'Distrito Nacional', 'GT.20': 'Suchitepéquez',
  'HN.11': 'Islas de la Bahía', 'MX.09': 'CDMX', 'NI.17': 'Costa Caribe Norte', 'NI.18': 'Costa Caribe Sur', 'PA.12': 'Ngäbe-Buglé',
  'PE.08': 'Cusco', 'PE.15': 'Lima', 'PE.LMA': 'Lima', 'VE.25': 'Distrito Capital', 'EC.15': 'Morona Santiago', 'NZ.F3': 'Manawatū-Whanganui',
};
/** Cities as people write them, when GeoNames has the English or the official name. */
const NAMES = {
  'US.New York City': 'New York', 'MX.Mexico City': 'Ciudad de México', 'GT.Guatemala City': 'Ciudad de Guatemala', 'PA.Panama City': 'Panamá',
  'MX.León de los Aldama': 'León', 'MX.Santiago de Querétaro': 'Querétaro', 'MX.Victoria de Durango': 'Durango', 'MX.Oaxaca de Juárez': 'Oaxaca',
  'MX.Xalapa de Enríquez': 'Xalapa', 'MX.Heroica Matamoros': 'Matamoros', 'MX.Heroica Nogales': 'Nogales', 'MX.Pachuca de Soto': 'Pachuca',
  'MX.Santiago de Tlaxcala': 'Tlaxcala', 'MX.Heroica Guaymas': 'Guaymas', 'MX.Chilpancingo de los Bravo': 'Chilpancingo',
};

const [cities, regions] = process.argv.slice(2).map((f) => readFileSync(f, 'utf8').split('\n').map((line) => line.split('\t')));
const regionNames = new Map(regions.map(([code, name]) => [code, name]));
const unknown = new Set();
const countries = Object.fromEntries(ACTIVE_COUNTRIES.map((c) => [c, new Map()]));
for (const f of cities) {
  const [name, lat, lng, kind, from, admin, people] = [f[1], f[4], f[5], f[7], f[8], f[10], Number(f[14])];
  const country = from === 'PR' ? 'US' : from;
  if (!countries[country] || LEFT_OUT.includes(kind)) continue;
  const code = `${from}.${admin}`;
  const plain = (REGIONS[code] ?? regionNames.get(code) ?? '').replace(/ (Department|Province|Region|District|Comarca|region)$/, '');
  const region = from === 'PR' ? 'PR' : regionOf(country, plain);
  if (!region) {
    unknown.add(`${code} ${plain}`);
    continue;
  }
  const written = (NAMES[`${country}.${name}`] ?? name).replace(/[;|]/g, ' ').trim();
  const key = `${written};${region}`;
  const before = countries[country].get(key);
  if (!before || before.people < people) countries[country].set(key, { name: written, region, lat, lng, people });
}
mkdirSync('public/cities', { recursive: true });
for (const [country, found] of Object.entries(countries)) {
  const list = [...found.values()].sort((a, b) => b.people - a.people || a.name.localeCompare(b.name));
  const used = [...new Set(list.map((c) => c.region))].sort();
  // Hundredths of a degree, about a kilometer. The largest first.
  const text = list.map((c) => [c.name, used.indexOf(c.region), Math.round(c.lat * 100), Math.round(c.lng * 100)].join(';')).join('|');
  const file = JSON.stringify({ regions: used, cities: text });
  writeFileSync(`public/cities/${country.toLowerCase()}.json`, `${file}\n`);
  console.log(country, list.length, `${Math.round(file.length / 1024)} KB`, list.slice(0, 12).map((c) => `${c.name} (${c.region})`).join(', '));
}
if (unknown.size > 0) console.log('Regions without a match:', [...unknown].join(', '));
