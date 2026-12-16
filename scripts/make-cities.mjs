// Makes src/data/cities.json: the largest cities of the world, so that a search for a
// city of a country where EventFinder is not available can say so.
// Usage: node scripts/make-cities.mjs cities15000.txt
// Data: GeoNames (https://download.geonames.org/export/dump/), CC BY 4.0.
import { readFileSync, writeFileSync } from 'node:fs';

/** The next countries to open have their small cities too. */
const DETAILED = ['ES', 'GB', 'IE', 'CU'];
/** Other names that people type. */
const ALSO = {
  ES: 'Seville Saragossa', GB: 'Londres Edimburgo', IE: 'Dublín', CU: 'La_Habana', FR: 'Niza Marsella Burdeos Estrasburgo',
  DE: 'Múnich Colonia Hamburgo Fráncfort Frankfurt Berlín', IT: 'Roma Milán Milano Venecia Nápoles Turín Génova Florence',
  PT: 'Lisboa Oporto', BE: 'Bruselas Amberes', NL: 'Ámsterdam La_Haya', CH: 'Ginebra Berna Zúrich', AT: 'Viena', PL: 'Varsovia Cracovia',
  CZ: 'Praga', GR: 'Atenas', DK: 'Copenhague', SE: 'Estocolmo', RU: 'Moscú', TR: 'Estambul', EG: 'El_Cairo', IL: 'Jerusalén',
  CN: 'Pekín Shanghái', JP: 'Tokio', KR: 'Seúl', IN: 'Nueva_Delhi Delhi Bombay', SG: 'Singapur', BR: 'Río_de_Janeiro Rio',
  PH: 'Manila', ZA: 'Ciudad_del_Cabo Johannesburgo', MA: 'Marrakech',
};

const best = new Map();
const add = (country, name, people) => {
  const key = `${country}|${name}`;
  best.set(key, Math.max(best.get(key) ?? 0, people));
};
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  const f = line.split('\t');
  const people = Number(f[14]);
  if (!f[1] || f[7] === 'PPLX' || people < (DETAILED.includes(f[8]) ? 15_000 : 100_000)) continue;
  add(f[8], f[1].replace(/[:|]/g, ' '), people);
}
for (const [country, names] of Object.entries(ALSO)) for (const n of names.split(' ')) add(country, n.replaceAll('_', ' '), 1_000_000);

const countries = {};
for (const [key, people] of [...best].sort()) {
  const [country, name] = key.split('|');
  (countries[country] ??= []).push(`${name}:${Math.round(people / 1000)}`);
}
// One country on each line, so that changes can be read.
const lines = Object.entries(countries).map(([c, list]) => `${JSON.stringify(c)}: ${JSON.stringify(list.join('|'))}`);
writeFileSync(new URL('../src/data/cities.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
console.log(`${best.size} cities of ${lines.length} countries`);
