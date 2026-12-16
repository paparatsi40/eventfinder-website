import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { byDistance, centerOf, cityNamed, distanceKm, distanceText, placeAt, radiusKm, toRemember, type Placed } from '../src/lib/near.ts';

const event = (city: string, lat: number | null, lng: number | null, country = 'US', more = {}): Placed => ({
  lat, lng, city, citySlug: city.toLowerCase().replace(/\W+/g, '-'), country, approximate: false, ...more,
});
const elCentro = event('El Centro, CA', 32.7926, -115.5631);
const calexico = event('Calexico, CA', 32.6789, -115.4989);
const mexicali = event('Mexicali, BC', 32.6245, -115.4523, 'MX');
const sanDiego = event('San Diego, CA', 32.7157, -117.1611);
const nowhere = event('Somewhere, CA', null, null);
const events = [sanDiego, nowhere, mexicali, elCentro, calexico];
const me = { lat: 32.7951234, lng: -115.5501234 };

test('closest first, and events without a position at the end', () => {
  const list = byDistance(events, me);
  assert.deepEqual(list.map((x) => x.event.city), ['El Centro, CA', 'Calexico, CA', 'Mexicali, BC', 'San Diego, CA', 'Somewhere, CA']);
  assert.deepEqual(list.map((x) => x.km !== null && x.km <= radiusKm('US')), [true, true, true, false, false]);
  assert.equal(Math.round(distanceKm(elCentro as { lat: number; lng: number }, sanDiego as { lat: number; lng: number })), 150);
  // Across the date line.
  assert.ok(distanceKm({ lat: -17, lng: 179.5 }, { lat: -17, lng: -179.5 }) < 120);
});

test('miles in the US, kilometers elsewhere; about, from the center of a city', () => {
  assert.equal(distanceText(5, 'US', false, 'en'), '3.1 mi away');
  assert.equal(distanceText(0.01, 'US', false, 'en'), '0.1 mi away');
  assert.equal(distanceText(5, 'MX', false, 'es'), 'A 5 km');
  assert.equal(distanceText(5.5, 'AR', false, 'es'), 'A 5,5 km');
  assert.equal(distanceText(3000, 'US', false, 'en'), '1,864 mi away');
  assert.equal(distanceText(0.3, 'US', true, 'en'), 'About 1 mi away, approximate location');
});

test('the place is named after the closest city inside the radius', () => {
  assert.deepEqual(placeAt(me, events), { ...me, name: 'El Centro, CA', country: 'US', by: 'location', exact: true });
  const denver = { lat: 39.7392, lng: -104.9903 };
  assert.equal(placeAt(denver, events)!.name, '');
  assert.equal(placeAt(me, [nowhere]), null);
  assert.equal(placeAt(me, []), null);
});

test('the position of the person is not what the browser remembers', () => {
  const saved = toRemember(placeAt(me, events)!, events);
  assert.deepEqual(saved, { lat: 32.79, lng: -115.56, name: 'El Centro, CA', country: 'US', by: 'location' });
  // Far from every event: to one decimal.
  assert.deepEqual(toRemember(placeAt({ lat: 39.7392, lng: -104.9903 }, events)!, events), {
    lat: 39.7, lng: -105, name: '', country: 'US', by: 'location',
  });
});

test('a search that names a city', () => {
  for (const query of ['el centro', 'El Centro, CA', ' EL CENTRO ca']) assert.equal(cityNamed(query, events)?.name, 'El Centro, CA', query);
  for (const query of ['', 'centro', 'music', 'somewhere']) assert.equal(cityNamed(query, events), null, query);
  const other = event('El Centro, TX', 30, -97);
  assert.equal(cityNamed('el centro', [...events, other]), null);
  assert.equal(cityNamed('el centro tx', [...events, other])?.name, 'El Centro, TX');
  assert.deepEqual(centerOf([elCentro, { ...elCentro, lat: 32.8 }]), { lat: 32.8, lng: -115.56 });
});
