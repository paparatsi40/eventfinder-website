import assert from 'node:assert/strict';
import { test } from 'node:test';
import { upcomingCities } from '../src/lib/cities.ts';
import { eventJsonLd, parseEventData, type SiteEvent } from '../src/lib/events.ts';
import { matches, toFeed } from '../src/lib/feed.ts';
import { lookUp } from '../src/lib/geocode.ts';
import { citySlugOf, cleanCity, stateCode } from '../src/lib/places.ts';

const NOW = Date.parse('2026-12-15T20:00:00Z');
const DAY = 86_400_000;
let id = 0;
const event = (data: Record<string, unknown> = {}): SiteEvent =>
  parseEventData(`id${++id}`, {
    title: 'Yard sale', category: 'OTHER', startAt: NOW + DAY, citySlug: 'x', city: 'El Centro', state: 'CA',
    venueName: 'Home', status: 'published', source: 'curated', ...data,
  })!;

test('states, city names and slugs', () => {
  assert.deepEqual(['ca', 'California', ' calif. ', 'new york', 'D.C.', 'BC', ''].map(stateCode), ['CA', 'CA', 'CA', 'NY', 'DC', null, null]);
  assert.equal(citySlugOf('El Centro', 'California'), 'el-centro-ca');
  assert.equal(citySlugOf('St. Louis', 'MO'), 'st-louis-mo');
  assert.equal(citySlugOf('La Cañada', 'CA'), 'la-canada-ca');
  assert.equal(citySlugOf('???', 'CA'), '');
  assert.deepEqual([' el   centro ', 'BRAWLEY', 'McAllen', 'winston-salem'].map(cleanCity), ['El Centro', 'Brawley', 'McAllen', 'Winston-Salem']);
});

test('the slug comes from the city and the state, not from the document', () => {
  assert.equal(event({ citySlug: 'el-centro' }).citySlug, 'el-centro-ca');
  assert.equal(event({ citySlug: 'admin' }).citySlug, 'el-centro-ca');
  assert.equal(event({ citySlug: undefined }).citySlug, null);
  assert.equal(event({ state: 'BC' }).citySlug, null);
});

test('cities: one per slug, most events first, indexable from three checked events', () => {
  const user = { source: 'user' };
  const cities = upcomingCities([
    event({ city: 'Yuma', state: 'AZ' }), event(), event(), event({ city: 'EL CENTRO' }),
    ...[1, 2, 3, 4].map(() => event({ city: 'Brawley', ...user })),
    event({ city: 'Seeley', startAt: NOW - 9 * DAY }), event({ city: 'Heber', status: 'cancelled' }),
  ], NOW);
  assert.deepEqual(cities.map((c) => [c.slug, c.name, c.events.length, c.indexable]), [
    ['brawley-ca', 'Brawley', 4, false], ['el-centro-ca', 'El Centro', 3, true], ['yuma-az', 'Yuma', 1, false],
  ]);
});

test('search by city, state or word, without accents and by the start of words', () => {
  const feed = toFeed(event({ title: 'Fiesta de Año Nuevo', description: 'Arts and crafts party' }));
  for (const q of ['el centro', 'CENTRO ca', 'california', 'ano', 'art', 'craft fiesta', '  ']) assert.ok(matches(feed, q), q);
  for (const q of ['entro', 'brawley', 'fiesta yuma', 'rafts']) assert.ok(!matches(feed, q), q);
});

test('an approximate location stays out of the structured data', () => {
  const at = { geoPoint: { latitude: 32.7, longitude: -115.5 } };
  const place = (e: SiteEvent) => eventJsonLd(e, 'x')!.location as Record<string, unknown>;
  assert.ok(place(event(at)).geo);
  assert.equal(place(event({ ...at, geoApproximate: true })).geo, undefined);
});

type Reply = object[] | Error;
/** Answers Nominatim requests in order; returns the parameters of each one. */
function fakeNominatim(...replies: Reply[]): URLSearchParams[] {
  const asked: URLSearchParams[] = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(String(url)).searchParams);
    const reply = replies.shift();
    if (!reply || reply instanceof Error) throw reply ?? new Error('unexpected request');
    return Response.json(reply);
  };
  return asked;
}
const street = (city: string, state: string, lat = 32.79, lon = -115.57) =>
  ({ lat: String(lat), lon: String(lon), place_rank: 30, address: { city, 'ISO3166-2-lvl4': `US-${state}` } });

test('geocoding: address found in the city as written', async () => {
  const asked = fakeNominatim([street('City of El Centro', 'CA')]);
  assert.deepEqual(await lookUp('1 A St', 'El Centro', 'CA'), {
    kind: 'ok', location: { coords: { lat: 32.79, lng: -115.57 }, approximate: false },
  });
  assert.equal(asked[0].get('street'), '1 A St');
  await lookUp('1 A St', 'El Centro', 'CA'); // Cached.
  assert.equal(asked.length, 1);
});

test('geocoding: another city or state has to be confirmed', async () => {
  fakeNominatim([street('Imperial', 'CA')]);
  const city = await lookUp('2 A St', 'El Centro', 'CA');
  assert.ok(city.kind === 'elsewhere' && city.city === 'Imperial' && !city.here.approximate);
  fakeNominatim([], [street('El Centro', 'TX', 29, -98)]);
  const state = await lookUp('3 A St', 'El Centro', 'CA');
  assert.ok(state.kind === 'elsewhere' && state.state === 'TX');
  assert.deepEqual(state.here, { coords: { lat: 32.792, lng: -115.56305 }, approximate: true });
});

test('geocoding: city center, unknown city and service down', async () => {
  const area = { lat: '32.7', lon: '-114.6', place_rank: 16, address: { city: 'Yuma' } };
  fakeNominatim([area], [], [area]); // An area is not an address.
  assert.deepEqual(await lookUp('4 A St', 'Yuma', 'AZ'), {
    kind: 'ok', location: { coords: { lat: 32.7, lng: -114.6 }, approximate: true },
  });
  fakeNominatim([], [], []);
  assert.equal((await lookUp('5 A St', 'Zzqxville', 'CA')).kind, 'unknown-city');
  fakeNominatim(new Error('down'));
  assert.deepEqual(await lookUp('6 A St', 'Brawley', 'CA'), {
    kind: 'ok', location: { coords: { lat: 32.97866, lng: -115.53027 }, approximate: true },
  });
});
