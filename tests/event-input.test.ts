import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { zonedToUtc } from '../src/lib/clock.ts';
import { CSV_HEADERS, parseCsv, readImport } from '../src/lib/csv-import.ts';
import { EVENT_TYPES } from '../src/lib/event-types.ts';
import {
  eventFields, moveTo, newEventFields, toRaw, validateEvent, withZone, type RawEvent,
} from '../src/lib/event-input.ts';
import { isIndexable, parseEventData } from '../src/lib/events.ts';

const LA = 'America/Los_Angeles';
const NOW = Date.parse('2026-12-15T20:00:00Z');
const raw: RawEvent = {
  title: ' Concert ', description: 'Live', eventType: 'music', date: '2026-12-18', endDate: '', startTime: '19:00', endTime: '22:00',
  country: 'US', city: 'el  centro', state: 'california', postalCode: '', timezone: '', venueName: 'Bucklin Park', address: '800 S 8th St', price: '',
};

test('local time to UTC, in winter, in summer and across clock changes', () => {
  assert.equal(zonedToUtc('2026-12-18', '19:00', LA), Date.parse('2026-12-19T03:00:00Z'));
  assert.equal(zonedToUtc('2026-07-04', '19:00', LA), Date.parse('2026-07-05T02:00:00Z'));
  assert.equal(zonedToUtc('2027-03-14', '02:30', LA), null);
  assert.equal(zonedToUtc('2027-03-14', '03:30', LA), Date.parse('2027-03-14T10:30:00Z'));
  assert.equal(zonedToUtc('2027-03-14', '01:30', LA), Date.parse('2027-03-14T09:30:00Z'));
  assert.ok(zonedToUtc('2026-11-01', '01:30', LA));
  assert.equal(zonedToUtc('2026-02-30', '10:00', LA), null);
  assert.equal(zonedToUtc('2026-12-18', '24:00', LA), null);
});

test('writes the canonical fields and the ones the app reads', () => {
  const { errors, value } = validateEvent(raw, NOW);
  assert.deepEqual(errors, []);
  assert.deepEqual(eventFields(value!, { coords: { lat: 32.78, lng: -115.56 }, approximate: false }), {
    title: 'Concert', description: 'Live', eventType: 'music', category: 'MUSIC', price: 0, priceText: '', postalCode: '',
    startAt: Date.parse('2026-12-19T03:00:00Z'), endAt: Date.parse('2026-12-19T06:00:00Z'),
    timezone: LA, city: 'El Centro', citySlug: 'el-centro-ca', state: 'CA', country: 'US',
    venueName: 'Bucklin Park', address: '800 S 8th St',
    date: Date.parse('2026-12-18T00:00:00Z'), endDate: null, time: '19:00',
    location: 'Bucklin Park, 800 S 8th St, El Centro, CA', latitude: 32.78, longitude: -115.56,
    geoApproximate: false,
  });
  const nowhere = eventFields(value!, { coords: null, approximate: false });
  assert.deepEqual([nowhere.latitude, nowhere.longitude], [0, 0]);
});

test('an event survives being saved, read and edited', () => {
  const { value } = validateEvent({ ...raw, endTime: '01:30', price: '12.5' }, NOW);
  assert.equal(value!.endAt, Date.parse('2026-12-19T09:30:00Z'));
  const saved = { ...eventFields(value!, { coords: { lat: 1, lng: 1 }, approximate: true }), ...newEventFields('u1', NOW), imageUrl: '' };
  const event = parseEventData('id1', saved)!;
  assert.deepEqual(toRaw(event), {
    ...raw, title: 'Concert', endTime: '01:30', price: '12.5', city: 'El Centro', state: 'CA', timezone: LA,
  });
  assert.equal(event.approximate, true);
  assert.equal(isIndexable(event, NOW), false);
  assert.equal(isIndexable(parseEventData('id1', { ...saved, ...newEventFields('u1', NOW, null) })!, NOW), true);
});

test('rejects bad input', () => {
  const bad: Partial<RawEvent>[] = [
    { title: ' ' }, { title: 'a'.repeat(201) }, { description: 'a'.repeat(5001) }, { eventType: 'toString' }, { eventType: 'MUSIC' }, { eventType: '' },
    { city: '' }, { city: '???' }, { city: 'a'.repeat(61) }, { state: 'Baja California' }, { state: '' },
    { country: 'ES' }, { country: 'mx' }, { country: '' }, { postalCode: '1'.repeat(13) }, { timezone: 'Europe/Madrid' }, { date: '2026-12-14' }, { date: '2030-01-01' }, { date: '' }, { startTime: '' },
    { endTime: '25:00' }, { venueName: '' }, { address: '' }, { price: '1'.repeat(61) },
  ];
  for (const change of bad) {
    assert.equal(validateEvent({ ...raw, ...change }, NOW).errors.length, 1, JSON.stringify(change).slice(0, 60));
  }
  assert.deepEqual(validateEvent({ ...raw, date: '2025-12-14' }, NOW, { allowPast: true }).errors, []);
});

test('each city has its own time zone', () => {
  const start = (change: Partial<RawEvent>) => new Date(validateEvent({ ...raw, ...change }, NOW).value!.startAt).toISOString();
  assert.equal(start({}), '2026-12-19T03:00:00.000Z');
  assert.equal(start({ city: 'Yuma', state: 'AZ' }), '2026-12-19T02:00:00.000Z');
  assert.equal(start({ city: 'El Paso', state: 'TX', timezone: 'America/Denver' }), '2026-12-19T02:00:00.000Z');
  assert.equal(start({ city: 'Austin', state: 'TX', timezone: 'America/Chicago' }), '2026-12-19T01:00:00.000Z');
});

test('moving an event to the city that was found keeps its local time', () => {
  const { value } = validateEvent(raw, NOW);
  const moved = withZone(moveTo(value!, 'Yuma', 'AZ'), 'America/Phoenix')!;
  assert.equal(moved.citySlug, 'yuma-az');
  assert.equal(new Date(moved.startAt).toISOString(), '2026-12-19T02:00:00.000Z');
  assert.equal(new Date(moved.endAt!).toISOString(), '2026-12-19T05:00:00.000Z');
  assert.equal(moveTo(value!, 'Dallas', 'TX').timezone, '');
});

test('CSV: quotes, commas, line breaks, BOM and Windows line ends', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, ""y""\nz",2\r\n\r\n,\r\n'), [['a', 'b'], ['x, "y"\nz', '2']]);
  assert.throws(() => parseCsv('a\n"b'));
});

test('the CSV template is valid, and its past dates stop it from being imported as is', () => {
  const template = readFileSync(new URL('../public/events-template.csv', import.meta.url), 'utf8');
  const rows = readImport(template, [], Date.parse('2026-01-01T00:00:00Z'));
  assert.deepEqual(rows.map((r) => r.errors), [[], [], [], []]);
  assert.equal(rows[0].externalUrl, 'https://example.com/concert');
  assert.deepEqual(rows.map((r) => r.value!.citySlug), ['el-centro-ca', 'yuma-az', 'el-paso-tx', 'mx/mexicali-bc']);
  assert.equal(rows[1].value!.startAt, Date.parse('2026-01-17T14:00:00Z'));
  assert.equal(rows[2].value!.startAt, Date.parse('2026-01-18T17:00:00Z'));
  assert.equal(rows[2].value!.price, 12.5);
  assert.ok(readImport(template, [], NOW).every((r) => r.errors.length === 1));
});

test('CSV: the template from before there were more countries gives the same events', () => {
  const read = (file: string) =>
    readImport(readFileSync(new URL(file, import.meta.url), 'utf8'), [], Date.parse('2026-01-01T00:00:00Z'));
  const [before, now] = ['fixtures/old-template.csv', '../public/events-template.csv'].map(read);
  assert.deepEqual(before.map((r) => r.errors), [[], [], []]);
  assert.deepEqual(
    before.map((r) => ({ ...r.value, description: '' })), now.slice(0, 3).map((r) => ({ ...r.value, description: '', postalCode: '' })),
  );
});

test('CSV: row errors and duplicates', () => {
  const good = 'Show,,music,12/20/2026,7:00 PM,,el centro,ca,Hall,1 Main St,,,';
  const text = [
    CSV_HEADERS.join(','), good, good,
    'Bad,,music,2026-12-20,19:00,,Mexicali,BC,Hall,1 Main St,,http://x.com/a.jpg,javascript:alert(1)',
    `${good},extra`,
  ].join('\n');
  const rows = readImport(text, [], NOW);
  assert.deepEqual(rows.map((r) => r.errors.length), [0, 0, 3, 1]);
  assert.deepEqual(rows.slice(0, 2).map((r) => r.duplicate), [false, true]);
  const existing = parseEventData('x', { title: 'SHOW', startAt: rows[0].value!.startAt, city: 'EL CENTRO', state: 'CA', citySlug: 'el-centro-ca' })!;
  assert.equal(readImport(text, [existing], NOW)[0].duplicate, true);
  assert.throws(() => readImport('title\nx', [], NOW), /Missing columns/);
});

test('every type of event maps to a category of the app', () => {
  const app = ['MUSIC', 'TECHNOLOGY', 'FOOD', 'SPORTS', 'ART', 'BUSINESS', 'EDUCATION', 'NETWORKING', 'OTHER'];
  for (const eventType of Object.keys(EVENT_TYPES)) {
    const fields = eventFields(validateEvent({ ...raw, eventType }, NOW).value!, { coords: null, approximate: false });
    assert.equal(fields.eventType, eventType);
    assert.ok(app.includes(String(fields.category)), eventType);
  }
});

test('CSV: type of event and coordinates', () => {
  const row = (type: string, lat: string, lng: string) =>
    readImport(
      'title,description,Event_Type,date,start_time,end_time,city,state,venue,address,price,image_url,external_url,latitude,longitude\n' +
        `Show,,${type},2026-12-20,19:00,,El Centro,CA,Hall,1 Main St,,,,${lat},${lng}`,
      [], NOW,
    )[0];
  const good = row('Yard Sale', '32.7761', '-115.5807');
  assert.deepEqual([good.errors, good.value!.eventType, good.coords], [[], 'yard-sale', { lat: 32.7761, lng: -115.5807 }]);
  assert.equal(row('music', '', '').coords, null);
  // Half a pair, a lost minus sign, the pair swapped, and text.
  for (const [lat, lng] of [['32.7', ''], ['32.7', '115.5'], ['-115.5', '32.7'], ['0', '0'], ['x', 'y']]) {
    assert.equal(row('music', lat, lng).errors.length, 1, `${lat},${lng}`);
  }
  assert.equal(row('concert', '', '').errors.length, 1);
});
