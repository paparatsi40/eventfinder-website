import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { endDay, nextOpening, spanOf, zonedToUtc } from '../src/lib/clock.ts';
import { readImport } from '../src/lib/csv-import.ts';
import { eventFields, toRaw, validateEvent, type RawEvent } from '../src/lib/event-input.ts';
import {
  byDate, comesAt, eventJsonLd, formatDate, formatShort, formatTime, isIndexable, isThisWeekend, isUpcoming, lookOf, parseEventData,
} from '../src/lib/events.ts';
import { featuredLimit, onSaleFrom, whyNot } from '../src/lib/featured.ts';
import { contentOf, factsOf } from '../src/lib/flyer/content.ts';
import { mergeFeed } from '../src/lib/live.ts';
import { toFeed } from '../src/lib/feed.ts';

const ZONE = 'America/Tijuana';
const DAY = 86_400_000;
const at = (date: string, time: string) => zonedToUtc(date, time, ZONE)!;
const clean = (text: string) => text.replace(/\s/g, ' ');
const raw: RawEvent = {
  title: 'Villa', description: 'Ice rink.', eventType: 'festival', date: '2026-12-11', endDate: '2027-01-06', startTime: '17:00',
  endTime: '23:00', country: 'MX', city: 'Mexicali', state: 'BC', postalCode: '', timezone: ZONE, venueName: 'FEX', address: 'Calle 1', price: '20',
};
const NOW = at('2026-12-17', '12:00');
const made = (more: Partial<RawEvent> = {}, now = at('2026-12-01', '12:00')) => {
  const { value, errors } = validateEvent({ ...raw, ...more }, now);
  assert.ok(value, errors.join(' '));
  const fields = eventFields(value, { coords: null, approximate: false });
  return { fields, event: parseEventData('villa', { ...fields, status: 'published', source: 'curated' })! };
};

test('the clock tells a daily event from one that does not close', () => {
  const span = (d1: string, t1: string, d2: string, t2: string) => spanOf(at(d1, t1), at(d2, t2), ZONE);
  const last = (d: string) => Date.parse(`${d}T00:00Z`);
  assert.deepEqual(span('2026-12-11', '17:00', '2027-01-06', '23:00'), { last: last('2027-01-06'), daily: true });
  assert.deepEqual(span('2026-12-11', '20:00', '2026-12-14', '02:00'), { last: last('2026-12-13'), daily: true });
  assert.deepEqual(span('2026-12-11', '18:00', '2026-12-13', '14:00'), { last: last('2026-12-13'), daily: false });
  // One day, one night, and one long night.
  assert.equal(span('2026-12-11', '17:00', '2026-12-11', '23:00'), null);
  assert.equal(span('2026-12-11', '20:00', '2026-12-12', '02:00'), null);
  assert.equal(span('2026-12-11', '17:00', '2026-12-12', '12:00'), null);
  assert.equal(endDay('2026-12-11', '', '20:00', '02:00'), '2026-12-12');
  assert.equal(endDay('2026-12-11', '2026-12-13', '20:00', '02:00'), '2026-12-14');
  assert.equal(endDay('2026-12-11', '2026-12-13', '18:00', '14:00'), '2026-12-13');
});

test('the form saves endAt, the old fields of the app, and reads them back', () => {
  const { fields, event } = made();
  assert.deepEqual([fields.startAt, fields.endAt], [at('2026-12-11', '17:00'), at('2027-01-06', '23:00')]);
  assert.deepEqual([fields.date, fields.time, fields.endDate], [Date.UTC(2026, 11, 11), '17:00', Date.UTC(2027, 0, 6)]);
  const back = toRaw(event);
  assert.deepEqual([back.date, back.endDate, back.startTime, back.endTime], ['2026-12-11', '2027-01-06', '17:00', '23:00']);
  for (const [startTime, endTime, endDate] of [['20:00', '02:00', '2026-12-13'], ['18:00', '14:00', '2026-12-13'], ['17:00', '23:00', '']]) {
    const again = toRaw(made({ startTime, endTime, endDate }).event);
    assert.deepEqual([again.date, again.endDate, again.startTime, again.endTime], ['2026-12-11', endDate, startTime, endTime]);
  }
  assert.equal(made({ endDate: '2026-12-11' }).fields.endDate, null);
});

test('what the form does not take', () => {
  const errors = (more: Partial<RawEvent>, now = at('2026-12-01', '12:00')) => validateEvent({ ...raw, ...more }, now).errors.length;
  assert.equal(errors({}), 0);
  assert.equal(errors({ endDate: '2026-12-10' }), 1);
  assert.equal(errors({ endDate: '2028-12-11' }), 1);
  assert.equal(errors({ endDate: 'soon' }), 1);
  assert.equal(errors({ endTime: '' }), 1);
  // It can be published while it lasts, and not after it.
  assert.equal(errors({}, NOW), 0);
  assert.equal(errors({}, at('2027-01-07', '12:00')), 1);
  assert.equal(errors({ endDate: '' }, NOW), 1);
});

test('the range and the hours of each day, in both languages', () => {
  const { event } = made();
  assert.equal(clean(formatShort(event, NOW, 'en')), 'Dec 11 – Jan 6 · 5 PM – 11 PM');
  assert.match(clean(formatShort(event, NOW, 'es')), /^11 dic – 6 ene · 5 p\. ?m\. – 11 p\. ?m\.$/);
  assert.equal(clean(formatDate(event, 'en')), 'Fri, Dec 11, 2026 – Wed, Jan 6, 2027');
  assert.equal(clean(formatTime(event, 'en')), '5:00 PM – 11:00 PM PST, daily');
  assert.match(clean(formatTime(event, 'es')), /, todos los días$/);
  const camp = made({ startTime: '18:00', endTime: '14:00', endDate: '2026-12-13' }).event;
  assert.equal(clean(formatShort(camp, NOW, 'en')), 'Dec 11 – Dec 13 · 6 PM');
  assert.match(clean(formatTime(camp, 'en')), /^6:00 PM – Dec 13, 2:00 PM PST$/);
  const flyer = contentOf(factsOf(event), 'en', '', NOW);
  assert.deepEqual([flyer.shortDate, flyer.startTime, flyer.time].map(clean), ['Dec 11 – Jan 6', '5 – 11 PM', '5 – 11 PM daily']);
  assert.equal(clean(contentOf(factsOf(event), 'es', '', NOW).shortDate), '11 dic – 6 ene');
  const ld = eventJsonLd(event, 'https://x.test/e') as { startDate: string; endDate: string };
  assert.deepEqual([ld.startDate, ld.endDate], ['2026-12-11T17:00:00-08:00', '2027-01-06T23:00:00-08:00']);
});

test('listed until it ends, in the place of its next opening', () => {
  const { event } = made();
  assert.ok(isUpcoming(event, at('2027-01-06', '22:59')) && isIndexable(event, at('2027-01-06', '22:59')));
  assert.ok(!isUpcoming(event, at('2027-01-06', '23:01')));
  assert.equal(comesAt(event, at('2026-12-01', '12:00')), at('2026-12-11', '17:00'));
  assert.equal(comesAt(event, NOW), at('2026-12-17', '17:00'));
  assert.equal(comesAt(event, at('2026-12-17', '20:00')), at('2026-12-17', '17:00'));
  assert.equal(comesAt(event, at('2026-12-17', '23:30')), at('2026-12-18', '17:00'));
  const night = made({ startTime: '20:00', endTime: '02:00' }).event;
  assert.equal(nextOpening(night.startAt!, night.endAt!, ZONE, at('2026-12-18', '01:00')), at('2026-12-17', '20:00'));
  const one = (date: string, startTime: string) => made({ date, startTime, endDate: '' }).event;
  const [before, after] = [one('2026-12-17', '13:00'), one('2026-12-18', '10:00')];
  assert.deepEqual([after, event, before].sort(byDate(NOW)), [before, event, after]);
  for (const day of ['2026-12-13', '2026-12-15', '2027-01-04']) assert.ok(isThisWeekend(event, at(day, '12:00'), ZONE) === (day !== '2027-01-04'), day);
  assert.notEqual(lookOf(event), lookOf(made({ endDate: '2027-01-05' }).event));
});

test('a long event that the build knew stays in the list of now', () => {
  const { event } = made();
  const built = [toFeed(event, NOW)];
  assert.equal(mergeFeed(built, { events: [event], until: null })[0], built[0]);
  assert.equal(mergeFeed(built, { events: [], until: null }).length, 0);
});

test('featured: on sale until a day before the last one, seven days at most', () => {
  const { event } = made();
  assert.equal(onSaleFrom(event), at('2026-12-04', '17:00'));
  assert.equal(whyNot(event, at('2026-12-03', '12:00')), 'early');
  assert.equal(whyNot(event, NOW), null);
  assert.equal(featuredLimit(event, NOW), NOW + 7 * DAY);
  assert.equal(whyNot(event, at('2027-01-05', '22:00')), null);
  assert.equal(featuredLimit(event, at('2027-01-05', '22:00')), event.endAt);
  assert.equal(whyNot(event, at('2027-01-06', '12:00')), 'soon');
  assert.equal(whyNot(event, at('2027-01-07', '12:00')), 'past');
});

test('CSV: end_date is optional', () => {
  const read = (header: string, row: string) => readImport(`title,description,eventType,date,start_time,end_time,city,state,venue,address,price,image_url,external_url${header}\nFair,,festival,2026-12-20,17:00,23:00,El Centro,CA,Hall,1 Main St,,,${row}`, [], NOW)[0];
  assert.equal(read('', '').value!.endDate, '');
  assert.equal(read(',end_date', ',').value!.endDate, '');
  const row = read(',end_date', ',12/27/2026');
  assert.deepEqual([row.errors, row.value!.endDate], [[], '2026-12-27']);
  assert.equal(row.value!.endAt! - row.value!.startAt, 7 * DAY + 6 * 3_600_000);
  assert.equal(read(',end_date', ',2026-12-01').errors.length, 1);
});
