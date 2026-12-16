import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { byCountry, upcomingCities } from '../src/lib/cities.ts';
import { ACTIVE_COUNTRIES, COUNTRIES, countryName, isActive, type CountryCode } from '../src/lib/countries.ts';
import { readImport } from '../src/lib/csv-import.ts';
import { elsewhereNames, findIn } from '../src/lib/elsewhere.ts';
import { eventFields, newEventFields, readPrice, toRaw, validateEvent, withZone, type RawEvent } from '../src/lib/event-input.ts';
import { eventJsonLd, formatPlace, formatPrice, formatTime, formatWhere, isUpcoming, mapTarget, parseEventData } from '../src/lib/events.ts';
import { matches, toFeed } from '../src/lib/feed.ts';
import { lookUp } from '../src/lib/geocode.ts';
import { citySlugOf, PILOT_CITIES, splitAddress, STATES } from '../src/lib/places.ts';
import { regionOf, regionOfIso, regionsOf } from '../src/lib/regions.ts';
import { SAME_CLOCK, zoneAt, zoneIn, zoneLabel } from '../src/lib/timezones.ts';

const NOW = Date.parse('2026-12-15T20:00:00Z');
const ALL = Object.keys(COUNTRIES) as CountryCode[];
const raw = (more: Partial<RawEvent>): RawEvent => ({
  title: 'Concierto', description: '', eventType: 'music', date: '2026-12-18', startTime: '19:00', endTime: '22:00',
  country: 'MX', city: 'Mexicali', state: 'BC', postalCode: '21100', timezone: '', venueName: 'Casa de la Cultura',
  address: 'Av. Reforma 123', price: '', ...more,
});

test('the list of active countries', () => {
  assert.deepEqual([...ACTIVE_COUNTRIES].sort().join(), 'AR,AU,BO,CA,CL,CO,CR,DO,EC,GT,HN,MX,NI,NZ,PA,PE,PY,SV,US,UY,VE');
  for (const c of ['ES', 'GB', 'IE', 'CU', 'XX', 'toString', '']) assert.equal(isActive(c), false, c);
});

test('every country is complete, also the ones to open later', () => {
  const paths = new Set<string>();
  for (const c of ALL) {
    const { zones, box, codes, path } = COUNTRIES[c];
    for (const zone of zones) assert.ok(zoneLabel(zone, 'en') && zoneLabel(zone, 'es'), zone);
    assert.ok(box[0] < box[2] && box[1] < box[3], c);
    const regions = regionsOf(c);
    assert.ok(regions.length >= 4, c);
    const slugs = regions.map((r) => citySlugOf('Centro', r.id, c));
    assert.ok(slugs.every(Boolean), c);
    assert.equal(new Set(slugs).size, regions.length, `${c}: two regions with one slug`);
    assert.equal(new Set(regions.map((r) => r.iso)).size, regions.length, `${c}: two regions with one ISO code`);
    for (const code of Object.keys(codes ?? {})) assert.ok(regions.some((r) => r.id === code), `${c} ${code}`);
    for (const r of regions) {
      for (const text of [r.id, r.name, r.name.toUpperCase(), ...r.others]) assert.equal(regionOf(c, text), r.id, `${c} ${text}`);
      assert.equal(regionOfIso(c, `${c}-${r.iso}`), r.id);
    }
    const prefix = path ?? c.toLowerCase();
    // "/es/" is the Spanish version of the site.
    assert.ok(prefix !== 'es' && prefix !== 'e' && !paths.has(prefix), prefix);
    paths.add(prefix);
  }
});

test('the slug of a city is unique among countries and regions', () => {
  const cases: [string, string, string, string][] = [
    ['El Centro', 'CA', 'US', 'el-centro-ca'], ['Mexicali', 'BC', 'MX', 'mx/mexicali-bc'], ['Vancouver', 'BC', 'CA', 'ca/vancouver-bc'],
    ['Sydney', 'NSW', 'AU', 'au/sydney-nsw'], ['Medellín', 'Antioquia', 'CO', 'co/medellin-antioquia'], ['Bogotá', 'DC', 'CO', 'co/bogota-dc'],
    ['Santiago', 'Región Metropolitana', 'CL', 'cl/santiago-region-metropolitana'], ['Auckland', 'Auckland', 'NZ', 'nz/auckland-auckland'],
    ['Madrid', 'Madrid', 'ES', 'spain/madrid-madrid'],
  ];
  for (const [city, state, country, slug] of cases) assert.equal(citySlugOf(city, state, country), slug);
  const same = [['MX', 'SON'], ['MX', 'BC'], ['HN', 'Cortés'], ['CR', 'San José'], ['US', 'TX'], ['US', 'WA'], ['AU', 'WA'], ['CA', 'ON']];
  assert.equal(new Set(same.map(([c, s]) => citySlugOf('San Pedro', s, c))).size, same.length);
  // A slash is what no slug of the US has, whatever the name of the city.
  for (const s of Object.keys(STATES)) assert.doesNotMatch(citySlugOf('mx/Mexicali', s), /\//);
  assert.equal(citySlugOf('Mexicali', '', 'MX'), '');
  // The longest that the form accepts fits in the rules.
  const longest = Math.max(...ALL.flatMap((c) => regionsOf(c).map((r) => citySlugOf('a'.repeat(60), r.id, c).length)));
  assert.ok(longest <= 100, String(longest));
});

test('zones with the same clock have it: they can stand for each other', () => {
  const offset = (zone: string, ms: number) =>
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(ms).find((p) => p.type === 'timeZoneName')!.value;
  for (const [first, ...others] of SAME_CLOCK) {
    for (const zone of others) {
      for (let month = 0; month < 14; month++) {
        const ms = Date.UTC(2026, 11 + month, 5, 12);
        assert.equal(offset(zone, ms), offset(first, ms), `${zone} and ${first}, ${new Date(ms).toISOString()}`);
      }
    }
  }
});

test('the time zone comes from the pin', async () => {
  const places: [string, CountryCode, string, number, number, string | null][] = [
    ['Mexicali', 'MX', 'BC', 32.6245, -115.4523, 'America/Tijuana'],
    ['Mexico City', 'MX', 'CDMX', 19.4326, -99.1332, 'America/Mexico_City'],
    ['Hermosillo', 'MX', 'SON', 29.0729, -110.9559, 'America/Hermosillo'],
    ['San Luis Río Colorado', 'MX', 'SON', 32.4561, -114.7719, 'America/Hermosillo'],
    ['Ciudad Juárez', 'MX', 'CHIH', 31.6904, -106.4245, 'America/Denver'],
    ['Chihuahua', 'MX', 'CHIH', 28.6353, -106.0889, 'America/Mexico_City'],
    ['Nuevo Laredo', 'MX', 'TAMPS', 27.4763, -99.5164, 'America/Matamoros'],
    ['Cancún', 'MX', 'QROO', 21.1619, -86.8515, 'America/Cancun'],
    ['Mazatlán', 'MX', 'SIN', 23.2494, -106.4111, 'America/Mazatlan'],
    ['Calexico', 'US', 'CA', 32.6789, -115.4989, 'America/Los_Angeles'],
    ['Phoenix', 'US', 'AZ', 33.4484, -112.074, 'America/Phoenix'],
    ['Yuma', 'US', 'AZ', 32.6927, -114.6277, 'America/Phoenix'],
    ['Window Rock', 'US', 'AZ', 35.6806, -109.0526, 'America/Denver'],
    ['El Paso', 'US', 'TX', 31.7619, -106.485, 'America/Denver'],
    ['Dallas', 'US', 'TX', 32.7767, -96.797, 'America/Chicago'],
    ['Detroit', 'US', 'MI', 42.33, -83.05, 'America/New_York'],
    ['Vancouver', 'CA', 'BC', 49.2827, -123.1207, 'America/Vancouver'],
    ['Toronto', 'CA', 'ON', 43.6532, -79.3832, 'America/Toronto'],
    ['Winnipeg', 'CA', 'MB', 49.8951, -97.1384, 'America/Winnipeg'],
    ['Calgary', 'CA', 'AB', 51.0447, -114.0719, 'America/Edmonton'],
    ['Yellowknife', 'CA', 'NT', 62.454, -114.3718, 'America/Edmonton'],
    ['Cambridge Bay', 'CA', 'NU', 69.1169, -105.0597, 'America/Cambridge_Bay'],
    ['Rankin Inlet', 'CA', 'NU', 62.8084, -92.0853, 'America/Rankin_Inlet'],
    ['Atikokan', 'CA', 'ON', 48.7556, -91.6217, 'America/Atikokan'],
    ['Regina', 'CA', 'SK', 50.4452, -104.6189, 'America/Regina'],
    ['Sydney', 'AU', 'NSW', -33.8688, 151.2093, 'Australia/Sydney'],
    ['Broken Hill', 'AU', 'NSW', -31.9505, 141.4533, 'Australia/Adelaide'],
    ['Gold Coast', 'AU', 'QLD', -28.0167, 153.4, 'Australia/Brisbane'],
    ['Easter Island', 'CL', 'Valparaíso', -27.15, -109.43, 'Pacific/Easter'],
    ['Galápagos', 'EC', 'Galápagos', -0.95, -90.97, 'Pacific/Galapagos'],
    ['San José', 'CR', 'San José', 9.93, -84.08, 'America/Costa_Rica'],
    // Not the country that was chosen: the person has to say it.
    ['the sea', 'MX', 'BC', 0, 0, null],
  ];
  for (const [name, country, region, lat, lng, zone] of places) assert.equal(await zoneAt(country, region, { lat, lng }), zone, name);
  // Without a pin, only where there is no doubt.
  assert.equal(await zoneAt('MX', 'BC', null), null);
  assert.equal(await zoneAt('US', 'TX', null), null);
  assert.equal(await zoneAt('US', 'CA', null), 'America/Los_Angeles');
  assert.equal(await zoneAt('GT', 'Petén', null), 'America/Guatemala');
  // A state with one zone next to the line of the table.
  assert.equal(zoneIn('US', 'CA', 'America/Phoenix'), 'America/Los_Angeles');
});

test('an event in Mexicali: what is saved, and what is shown', async () => {
  const { errors, value } = validateEvent(raw({ price: '$150 MXN' }), NOW);
  assert.deepEqual(errors, []);
  assert.equal(value!.timezone, '');
  const zone = await zoneAt('MX', 'BC', { lat: 32.6245, lng: -115.4523 });
  const input = withZone(value!, zone!)!;
  const fields = eventFields(input, { coords: { lat: 32.6245, lng: -115.4523 }, approximate: false });
  assert.deepEqual(
    Object.fromEntries(['country', 'state', 'citySlug', 'postalCode', 'timezone', 'time', 'location', 'price', 'priceText', 'category', 'latitude', 'longitude']
      .map((k) => [k, fields[k]])),
    {
      country: 'MX', state: 'BC', citySlug: 'mx/mexicali-bc', postalCode: '21100', timezone: 'America/Tijuana', time: '19:00',
      location: 'Casa de la Cultura, Av. Reforma 123, Mexicali, BC 21100, México', price: 150, priceText: '$150 MXN',
      category: 'MUSIC', latitude: 32.6245, longitude: -115.4523,
    },
  );
  assert.equal(fields.date, Date.parse('2026-12-18T00:00:00Z'));
  assert.equal(fields.startAt, Date.parse('2026-12-19T03:00:00Z'));
  const e = parseEventData('id1', { ...fields, ...newEventFields('u', NOW, null) })!;
  assert.equal(e.citySlug, 'mx/mexicali-bc');
  assert.match(formatTime(e), /^7:00\sPM – 10:00\sPM PST$/);
  assert.equal(formatPlace(e), 'Casa de la Cultura · Av. Reforma 123 · Mexicali, BC 21100, Mexico');
  assert.equal(formatWhere(e), 'Casa de la Cultura · Mexicali, BC, Mexico');
  assert.equal(mapTarget(e), 'Casa de la Cultura, Av. Reforma 123, Mexicali, BC 21100, Mexico');
  assert.equal(formatPrice(e), '$150 MXN');
  const ld = eventJsonLd(e, 'x') as any;
  assert.equal(ld.startDate, '2026-12-18T19:00:00-08:00');
  assert.deepEqual([ld.location.address.addressCountry, ld.location.address.addressRegion, ld.offers], ['MX', 'BC', undefined]);
  assert.deepEqual(toRaw(e), { ...raw({ price: '$150 MXN' }), timezone: 'America/Tijuana' });
  for (const q of ['mexicali', 'baja california', 'méxico', 'Mexicali, BC, Mexico']) assert.ok(matches(toFeed(e, NOW), q), q);
});

test('the same hour is another moment in another city of the same country', () => {
  const at = (zone: string) => new Date(withZone(validateEvent(raw({}), NOW).value!, zone)!.startAt).toISOString();
  assert.equal(at('America/Tijuana'), '2026-12-19T03:00:00.000Z');
  assert.equal(at('America/Mexico_City'), '2026-12-19T01:00:00.000Z');
});

test('an old event without a country is in the US', () => {
  const old = { title: 'Show', startAt: NOW + 86_400_000, city: 'El Centro', state: 'CA', citySlug: 'el-centro-ca', venueName: 'Hall', price: 5 };
  const e = parseEventData('id1', old)!;
  assert.deepEqual([e.country, e.citySlug, formatWhere(e), formatPrice(e)], ['US', 'el-centro-ca', 'Hall · El Centro, CA', '$5.00']);
  assert.equal(isUpcoming(e, NOW), true);
  for (const country of [null, 'Mexico', 'mx', 5]) assert.equal(parseEventData('x', { ...old, country })!.country, 'US');
  // Of a country that is not active: its page works, but it is in no list.
  assert.equal(isUpcoming(parseEventData('x', { ...old, country: 'ES' })!, NOW), false);
});

test('prices: any text, and a number for the app', () => {
  const cases: [string, string, number, string][] = [
    ['', 'US', 0, ''], ['Free', 'US', 0, ''], ['gratis', 'MX', 0, ''], ['0', 'MX', 0, ''], ['0.00', 'US', 0, ''],
    ['12.50', 'US', 12.5, ''], ['$5', 'US', 5, ''], ['5–10 USD', 'US', 5, '5–10 USD'],
    ['150', 'MX', 150, '150'], ['$1,200.50 MXN', 'MX', 1200.5, '$1,200.50 MXN'], ['25.000 COP', 'CO', 25000, '25.000 COP'],
    ['1.200,50 ARS', 'AR', 1200.5, '1.200,50 ARS'], ['S/ 20', 'PE', 20, 'S/ 20'], ['Donation', 'CA', 0, 'Donation'],
  ];
  for (const [text, country, price, priceText] of cases) assert.deepEqual(readPrice(text, country), { price, priceText }, `${text} ${country}`);
});

test('the address without what is in its own fields, in each country', () => {
  const street = (address: string, city: string, state: string, country: string) => splitAddress(address, city, state, country);
  assert.deepEqual(street('Av. Reforma 123, Mexicali, Baja California 21100, México', 'Mexicali', 'BC', 'MX'), { street: 'Av. Reforma 123', postalCode: '21100' });
  assert.deepEqual(street('100 Main St, Vancouver, BC V6B 1A1', 'Vancouver', 'BC', 'CA'), { street: '100 Main St', postalCode: 'V6B 1A1' });
  assert.deepEqual(street('1 George St, Sydney NSW 2000', 'Sydney', 'NSW', 'AU'), { street: '1 George St', postalCode: '2000' });
  assert.deepEqual(street('Av. Corrientes, 1234', 'Buenos Aires', 'CABA', 'AR'), { street: 'Av. Corrientes, 1234', postalCode: '' });
});

test('cities in groups by country', () => {
  const at = (country: string, city: string, state: string) =>
    parseEventData('x', { title: 'a', startAt: NOW + 1e7, country, city, state, citySlug: 'x' })!;
  const list = [at('MX', 'Mexicali', 'BC'), at('US', 'Yuma', 'AZ'), at('US', 'El Centro', 'CA'), at('MX', 'Tecate', 'BC'), at('US', 'Yuma', 'AZ')];
  assert.deepEqual(
    byCountry(upcomingCities(list, NOW)).map((g) => [g.country, ...g.cities.map((c) => c.slug)]),
    [['US', 'yuma-az', 'el-centro-ca'], ['MX', 'mx/mexicali-bc', 'mx/tecate-bc']],
  );
});

test('searching a place where EventFinder is not available', () => {
  const names = elsewhereNames(JSON.parse(readFileSync(new URL('../src/data/cities.json', import.meta.url), 'utf8')));
  const of = (q: string) => {
    const found = findIn(names, q);
    return found && `${found.country}${found.also ? ' also' : ''}`;
  };
  for (const q of ['Madrid', 'madrid, spain', 'Madrid España', 'sevilla', 'Seville', 'España', 'spain']) assert.equal(of(q), 'ES', q);
  for (const [q, c] of [['La Habana', 'CU'], ['Dublin', 'IE'], ['Londres', 'GB'], ['uk', 'GB'], ['São Paulo', 'BR'], ['Tokyo', 'JP'], ['brasil', 'BR'], ['Cuba', 'CU']]) {
    assert.equal(of(q), c, q);
  }
  for (const q of ['London', 'Barcelona', 'Birmingham']) assert.match(of(q) ?? '', / also$/, q);
  assert.equal(of('London, United Kingdom'), 'GB');
  for (const q of ['Mexicali', 'El Centro', 'Calexico', 'Toronto', 'Sydney', 'Bogotá', 'Melbourne', 'Valencia', 'Santiago', 'San Juan', 'jazz', 'yard sale', 'mexico', 'zzz']) {
    assert.equal(of(q), null, q);
  }
  for (const country of Object.keys(names)) assert.ok(!isActive(country) && countryName(country, 'es'), country);
});

test('CSV: the country column, and files without it', () => {
  const header = 'title,description,eventType,date,start_time,end_time,country,city,state,postal_code,venue,address,price,image_url,external_url,latitude,longitude';
  const row = (country: string, city: string, state: string, at = ',') =>
    readImport(`${header}\nShow,,music,2026-12-20,19:00,,${country},${city},${state},,Hall,1 Main St,,,,${at}`, [], NOW)[0];
  const mexicali = row('MX', 'Mexicali', 'Baja California', '32.6245,-115.4523');
  assert.deepEqual([mexicali.errors, mexicali.value!.citySlug, mexicali.value!.timezone], [[], 'mx/mexicali-bc', '']);
  assert.equal(row('mexico', 'Mexicali', 'BC').value!.country, 'MX');
  assert.equal(row('', 'El Centro', 'CA').value!.country, 'US');
  assert.equal(row('ca', 'Vancouver', 'British Columbia').value!.citySlug, 'ca/vancouver-bc');
  assert.equal(row('ES', 'Madrid', 'Madrid').errors[0], 'Choose a country from the list.');
  assert.equal(row('MX', 'Mexicali', 'Texas').errors.length, 1);
  assert.equal(row('MX', 'Mexicali', 'BC', '32.6,115.4').errors.length, 1); // The minus sign lost.
});

/** Answers requests in order; returns what was asked. */
function fakeServices(...replies: object[]): URL[] {
  const asked: URL[] = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(String(url)));
    return Response.json(replies.shift());
  };
  return asked;
}

test('geocoding asks only for the chosen country, with the names of the country', async () => {
  const place = { venueName: '', address: 'Av. Reforma 123', city: 'mexicali', state: 'BC', country: 'MX', postalCode: '21100' };
  const hit = {
    lat: '32.66', lon: '-115.46', place_rank: 26, category: 'highway',
    address: { road: 'Avenida Reforma', city: 'Mexicali', state: 'Baja California', 'ISO3166-2-lvl4': 'MX-BCN' },
  };
  const asked = fakeServices([hit]);
  assert.deepEqual(await lookUp(place), { kind: 'ok', location: { coords: { lat: 32.66, lng: -115.46 }, approximate: false } });
  const q = asked[0].searchParams;
  assert.deepEqual(
    ['countrycodes', 'state', 'city', 'postalcode', 'accept-language'].map((k) => q.get(k)),
    ['mx', 'Baja California', 'mexicali', '21100', 'es'],
  );
  // Photon has no filter of country: one across the border does not count.
  const photon = (p: object) => ({ features: [{ geometry: { coordinates: [-115.4, 32.6] }, properties: {
    type: 'house', housenumber: '123', street: 'Avenida Reforma', city: 'Mexicali', state: 'Baja California', countrycode: 'MX', ...p } }] });
  const center = [{ lat: '32.62', lon: '-115.45', place_rank: 16, category: 'boundary', address: { city: 'Mexicali' } }];
  fakeServices([], photon({}));
  assert.equal(((await lookUp({ ...place, address: 'Reforma 123' })) as any).location.approximate, false);
  fakeServices([], photon({ countrycode: 'US' }), center);
  assert.equal(((await lookUp({ ...place, address: 'Calle Reforma 123' })) as any).location.approximate, true);
  fakeServices([], photon({ housenumber: '9' }), center);
  assert.equal(((await lookUp({ ...place, address: 'Avenida Reforma 123' })) as any).location.approximate, true);
});

test('the old pilot cities keep their redirects', () => assert.equal(PILOT_CITIES.length, 6));
