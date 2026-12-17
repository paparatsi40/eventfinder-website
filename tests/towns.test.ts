import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { ACTIVE_COUNTRIES, COUNTRIES } from '../src/lib/countries.ts';
import { citySlugOf } from '../src/lib/places.ts';
import { regionsOf } from '../src/lib/regions.ts';
import {
  closestTown, countriesAt, likelyCountry, parseTowns, partsOf, placeOfTown, slugOfPlace, suggestTowns, townsNamed, type Town,
} from '../src/lib/towns.ts';

const lists = Object.fromEntries(
  ACTIVE_COUNTRIES.map((c) => [c, parseTowns(c, JSON.parse(readFileSync(new URL(`../public/cities/${c.toLowerCase()}.json`, import.meta.url), 'utf8')))]),
) as Record<string, Town[]>;
const labels = (towns: Town[]) => towns.map((x) => `${x.name}, ${x.state}`);

test('every active country has its towns, inside it, with a region of the list', () => {
  for (const c of ACTIVE_COUNTRIES) {
    const regions = new Set(regionsOf(c).map((r) => r.id));
    const [south, west, north, east] = COUNTRIES[c].box;
    assert.ok(lists[c].length > 90, c);
    for (const x of lists[c]) {
      assert.ok(regions.has(x.state), `${c} ${x.name}: ${x.state}`);
      assert.ok(citySlugOf(x.name, x.state, c), `${c} ${x.name}`);
      assert.ok(x.lat > south - 1 && x.lat < north + 1 && x.lng > west - 1 && x.lng < east + 1 || ['EC', 'US', 'CL', 'NZ', 'AU', 'CO'].includes(c), `${c} ${x.name} ${x.lat},${x.lng}`);
    }
  }
});

test('a name finds its town, with or without accents, region and capitals', () => {
  for (const q of ['Heber, CA', 'heber ca', 'HEBER california']) assert.equal(labels(townsNamed(lists.US, q))[0], 'Heber, CA', q);
  assert.equal(labels(townsNamed(lists.MX, 'ciudad de mexico'))[0], 'Ciudad de México, CDMX');
  assert.equal(labels(townsNamed(lists.MX, 'tecate bc'))[0], 'Tecate, BC');
  assert.equal(labels(townsNamed(lists.MX, 'Tecate, Baja California'))[0], 'Tecate, BC');
  assert.equal(labels(townsNamed(lists.US, 'Springfield')).length > 5, true);
  assert.deepEqual(townsNamed(lists.US, 'yard sale'), []);
  assert.deepEqual(townsNamed(lists.US, ''), []);
});

test('suggestions while writing: what begins like it, the largest first', () => {
  assert.equal(labels(suggestTowns(lists.US, 'el cen'))[0], 'El Centro, CA');
  assert.equal(labels(suggestTowns(lists.US, 'san d'))[0], 'San Diego, CA');
  assert.ok(labels(suggestTowns(lists.US, 'springfield, i')).every((x) => /^Springfield, I[A-Z]$/.test(x)));
  assert.ok(labels(suggestTowns(lists.MX, 'mexicali')).includes('Mexicali, BC'));
  assert.equal(suggestTowns(lists.US, 'a').length, 6);
  assert.deepEqual(suggestTowns(lists.US, 'zzzzz'), []);
});

test('the town where a person is, on each side of a border', () => {
  const at = (lat: number, lng: number) => {
    const found = closestTown({ lat, lng }, countriesAt({ lat, lng }).flatMap((c) => lists[c]));
    return found && `${found.name}, ${found.state}`;
  };
  assert.equal(at(32.795123, -115.550123), 'El Centro, CA');
  assert.equal(at(32.731, -115.53), 'Heber, CA');
  assert.equal(at(32.6245, -115.4523), 'Mexicali, BC');
  assert.equal(at(39.7392, -104.9903), 'Denver, CO');
  assert.equal(at(9.93, -84.08), 'San José, San José');
  assert.equal(at(18.4655, -66.1057), 'San Juan, PR');
  assert.equal(at(30, -40), null);
  assert.ok(!countriesAt({ lat: 19.43, lng: -99.13 }).includes('US') && countriesAt({ lat: 21.3, lng: -157.85 }).includes('US'));
});

test('a town as "my city": its slug is the one of its events', () => {
  const place = placeOfTown(townsNamed(lists.MX, 'Mexicali')[0]);
  assert.deepEqual(partsOf(place), { city: 'Mexicali', state: 'BC' });
  assert.equal(slugOfPlace(place), 'mx/mexicali-bc');
  assert.equal(slugOfPlace({ name: 'El Centro, CA', country: 'US' }), 'el-centro-ca');
  assert.equal(slugOfPlace({ name: '', country: 'US' }), '');
  assert.deepEqual(Object.keys(place).sort(), ['by', 'country', 'lat', 'lng', 'name']);
});

test('the country to start with', () => {
  assert.equal(likelyCountry([null, 'MX'], ['en-US']), 'MX');
  assert.equal(likelyCountry([null, 'ES'], ['es', 'es-CO', 'en-US']), 'CO');
  assert.equal(likelyCountry([], ['es-419', 'fr-FR']), 'US');
  assert.equal(likelyCountry([], ['zh-Hans-AU']), 'AU');
});
