import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { upcomingCities } from '../src/lib/cities.ts';
import { eventJsonLd, formatPlace, mapTarget, parseEventData, type SiteEvent } from '../src/lib/events.ts';
import { matches, toFeed } from '../src/lib/feed.ts';
import { lookUp } from '../src/lib/geocode.ts';
import { citySlugOf, cleanCity, splitAddress, stateCode } from '../src/lib/places.ts';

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

test('the address without the city, state and postal code that people add to it', () => {
  const cases: [string, string, string][] = [
    ['2001 Ocotillo Dr, El Centro, CA 92243', '2001 Ocotillo Dr', '92243'],
    ['2001 Ocotillo Dr El  Centro california 92243-1234', '2001 Ocotillo Dr', '92243'],
    ['2001 Ocotillo Dr, el centro, Ca., USA', '2001 Ocotillo Dr', ''],
    ['2001 Ocotillo Dr, El Centro', '2001 Ocotillo Dr', ''],
    ['2001 Ocotillo Dr, CA 92243', '2001 Ocotillo Dr', '92243'],
    ['2001 Ocotillo Dr, 92243', '2001 Ocotillo Dr', '92243'],
    // Nothing to take away.
    ['800 S 8th St', '800 S 8th St', ''],
    ['100 El Centro', '100 El Centro', ''],
    ['Highway 12345', 'Highway 12345', ''],
    ['5 Main St, Imperial, CA', '5 Main St, Imperial, CA', ''],
    ['El Centro, CA', 'El Centro, CA', ''],
  ];
  for (const [address, street, postalCode] of cases) {
    assert.deepEqual(splitAddress(address, 'El Centro', 'CA'), { street, postalCode }, address);
  }
  assert.equal(splitAddress('12 Elm Ct', 'Hartford', 'CT').street, '12 Elm Ct');
});

test('the place is shown without repeating the city and the state', () => {
  const e = event({ venueName: 'Southwest High School', address: '2001 Ocotillo Dr, El Centro, CA 92243' });
  assert.equal(formatPlace(e), 'Southwest High School · 2001 Ocotillo Dr · El Centro, CA 92243');
  assert.equal(mapTarget(e), 'Southwest High School, 2001 Ocotillo Dr, El Centro, CA 92243');
  assert.equal(formatPlace(event({ venueName: 'Hall', address: '1 A St' })), 'Hall · 1 A St · El Centro, CA');
});

test('type of event: the new field, or the closest to the category', () => {
  const type = (data: Record<string, unknown>) => event(data).eventType;
  assert.equal(type({ eventType: 'yard-sale', category: 'OTHER' }), 'yard-sale');
  assert.equal(type({ category: 'music' }), 'music');
  assert.equal(type({ eventType: 'constructor', category: 'FOOD' }), 'food');
  assert.equal(type({ category: 'toString' }), 'other');
});

const down = new Error('down');
/** Answers requests in order; returns what was asked. */
function fakeServices(...replies: (object | Error)[]): URL[] {
  const asked: URL[] = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(String(url)));
    const reply = replies.shift();
    if (!reply || reply instanceof Error) throw reply ?? new Error('unexpected request');
    return Response.json(reply);
  };
  return asked;
}
const at = (address: string, city = 'El Centro', state = 'CA', venueName = 'Home') => ({ venueName, address, city, state, country: 'US' });
const hit = (city: string, state: string, more = {}) => ({
  lat: '32.79', lon: '-115.57', place_rank: 30, category: 'place', address: { city, 'ISO3166-2-lvl4': `US-${state}` }, ...more,
});
const photon = (properties: object) => ({
  features: [{
    geometry: { coordinates: [-115.58, 32.77] },
    properties: { type: 'house', housenumber: '10', street: 'Ocotillo Drive', city: 'El Centro', state: 'California', ...properties },
  }],
});
const FOUND = { kind: 'ok', location: { coords: { lat: 32.79, lng: -115.57 }, approximate: false } };
const BY_PHOTON = { kind: 'ok', location: { coords: { lat: 32.77, lng: -115.58 }, approximate: false } };
const CENTER = { kind: 'ok', location: { coords: { lat: 32.792, lng: -115.56305 }, approximate: true } };

test('geocoding 1: the address, without the city that was typed in it', async () => {
  const asked = fakeServices([hit('City of El Centro', 'CA')]);
  const place = at('2001 Ocotillo Dr, El Centro, CA 92243');
  assert.deepEqual(await lookUp(place), FOUND);
  const q = asked[0].searchParams;
  assert.deepEqual([q.get('street'), q.get('city'), q.get('postalcode')], ['2001 Ocotillo Dr', 'El Centro', '92243']);
  await lookUp(place); // Cached.
  assert.equal(asked.length, 1);
});

test('geocoding 2: the name of the venue, only when it is the same', async () => {
  const school = hit('El Centro', 'CA', { name: 'Southwest High School', category: 'amenity' });
  const area = hit('El Centro', 'CA', { place_rank: 21 }); // A postal code is not an address.
  const asked = fakeServices([area], [school]);
  assert.deepEqual(await lookUp(at('11 A St', 'El Centro', 'CA', 'Southwest High School')), FOUND);
  assert.equal(asked[1].searchParams.get('q'), 'Southwest High School, El Centro, CA');
  fakeServices([], [hit('El Centro', 'CA', { name: 'Home Depot' })], { features: [] });
  assert.deepEqual(await lookUp(at('12 A St')), CENTER);
});

test('geocoding 3: Photon, with the right number, street and city', async () => {
  const asked = fakeServices([], [], photon({}));
  assert.deepEqual(await lookUp(at('10 Ocotilo Dr')), BY_PHOTON); // One letter missing.
  assert.equal(asked[2].host, 'photon.komoot.io');
  const wrong = [{ housenumber: '12' }, { street: 'Main Street' }, { city: 'Imperial' }, { state: 'Texas' }, { type: 'city' }];
  for (const [i, properties] of wrong.entries()) {
    fakeServices([], [], photon(properties));
    assert.deepEqual(await lookUp(at(`10 Ocotillo Dr ${'#'.repeat(i + 1)}`)), CENTER, JSON.stringify(properties));
  }
});

test('geocoding: another city or state has to be confirmed', async () => {
  fakeServices([hit('Imperial', 'CA')]);
  const city = await lookUp(at('2 A St'));
  assert.ok(city.kind === 'elsewhere' && city.city === 'Imperial' && !city.here.approximate);
  fakeServices([hit('El Centro', 'TX', { lat: '29', lon: '-98' })]);
  const state = await lookUp(at('3 A St'));
  assert.ok(state.kind === 'elsewhere' && state.state === 'TX');
  assert.deepEqual(state.here, CENTER.location);
});

test('geocoding 4: city center, unknown city and services down', async () => {
  const yuma = hit('Yuma', 'AZ', { place_rank: 16, category: 'boundary', lat: '32.7', lon: '-114.6' });
  fakeServices([yuma], [], { features: [] }, [yuma]);
  assert.deepEqual(await lookUp(at('4 A St', 'Yuma', 'AZ')), {
    kind: 'ok', location: { coords: { lat: 32.7, lng: -114.6 }, approximate: true },
  });
  fakeServices([], [], { features: [] }, []);
  assert.equal((await lookUp(at('5 A St', 'Zzqxville'))).kind, 'unknown-city');
  fakeServices(down, down, photon({}));
  assert.deepEqual(await lookUp(at('10 Ocotillo Dr')), BY_PHOTON);
  fakeServices(down, down, down);
  assert.deepEqual(await lookUp(at('6 A St')), CENTER);
  fakeServices([hit('El Centro', 'CA')]); // A failure is not remembered.
  assert.deepEqual(await lookUp(at('6 A St')), FOUND);
});
