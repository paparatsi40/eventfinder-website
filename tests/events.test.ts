import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import {
  eventJsonLd, eventSlug, formatDate, formatPlace, formatTime, isIndexable, isoWithOffset, isPast,
  isThisWeekend, isUpcoming, isVisible, jsonForScript, parseEvent, type FirestoreDocument, type SiteEvent,
} from '../src/lib/events.ts';

const s = (stringValue: string) => ({ stringValue });
const i = (n: number) => ({ integerValue: String(n) });
const doc = (fields: FirestoreDocument['fields'], id = 'AbCdEfGhIjKlMnOpQrSt'): FirestoreDocument => ({
  name: `projects/p/databases/(default)/documents/events/${id}`,
  fields: { title: s('Show'), ...fields },
});
const parse = (fields: FirestoreDocument['fields']): SiteEvent => {
  const e = parseEvent(doc(fields));
  assert.ok(e);
  return e;
};

const NOW = Date.parse('2026-12-15T20:00:00Z'); // Tuesday noon in California
const START = Date.parse('2026-12-19T03:00:00Z'); // Friday 18, 7 PM in California
const full = { startAt: i(START), citySlug: s('el-centro-ca'), city: s('El Centro'), state: s('CA'), venueName: s('Hall'), timezone: s('America/Los_Angeles'), source: s('curated') };

test('old document: UTC day, no time, 0,0 ignored, unknown category', () => {
  const e = parse({
    date: i(Date.parse('2025-12-31T00:00:00Z')), time: s(''), location: s(' dhaka '), category: s('constructor'),
    latitude: { doubleValue: 0 }, longitude: { doubleValue: 0 }, geoPoint: { nullValue: null },
  });
  assert.equal(formatDate(e), 'Wed, Dec 31, 2025');
  assert.equal(formatTime(e), '');
  assert.equal(formatPlace(e), 'dhaka');
  assert.equal(e.eventType, 'other');
  assert.equal(e.coords, null);
  assert.equal(isIndexable(e, Date.parse('2025-12-30T00:00:00Z')), false);
  assert.equal(eventJsonLd(e, 'x'), null);
});

test('0,0 geoPoint falls back to latitude and longitude', () => {
  const e = parse({ geoPoint: { geoPointValue: {} }, latitude: { doubleValue: 32.79 }, longitude: { doubleValue: -115.56 } });
  assert.deepEqual(e.coords, { lat: 32.79, lng: -115.56 });
});

test('new document is shown in its own time zone', () => {
  const e = parse(full);
  assert.equal(formatDate(e), 'Fri, Dec 18, 2026');
  assert.match(formatTime(e), /^7:00\sPM PST$/);
  assert.equal(isoWithOffset(START, 'America/Los_Angeles'), '2026-12-18T19:00:00-08:00');
  assert.equal(isoWithOffset(START, 'UTC'), '2026-12-19T03:00:00+00:00');
  assert.equal(isIndexable(e, NOW), true);
});

test('weekend is Friday to Sunday in the city', () => {
  const at = (iso: string) => isThisWeekend(parse({ ...full, startAt: i(Date.parse(iso)) }), NOW, 'America/Los_Angeles');
  assert.equal(at('2026-12-18T07:30:00Z'), false); // Thursday 11:30 PM
  assert.equal(at('2026-12-18T08:30:00Z'), true); // Friday 12:30 AM
  assert.equal(at('2026-12-21T07:30:00Z'), true); // Sunday 11:30 PM
  assert.equal(at('2026-12-21T08:30:00Z'), false); // Monday
  const sunday = Date.parse('2026-12-20T20:00:00Z');
  assert.equal(isThisWeekend(parse(full), sunday, 'America/Los_Angeles'), true);
});

test('past, cancelled and incomplete events are not indexable', () => {
  assert.equal(isPast(parse(full), START + 5 * 3_600_000), false);
  assert.equal(isPast(parse(full), START + 7 * 3_600_000), true);
  assert.equal(isPast(parse({ ...full, endAt: i(START + 3_600_000) }), START + 2 * 3_600_000), true);
  assert.equal(isUpcoming(parse({ ...full, status: s('cancelled') }), NOW), false);
  assert.equal(isIndexable(parse({ ...full, state: s('Nowhere') }), NOW), false);
  assert.equal(isPast(parse({}), NOW), true);
});

test('only curated or reviewed events are indexable', () => {
  const user = { ...full, source: s('user') };
  assert.equal(isIndexable(parse(user), NOW), false);
  assert.equal(isUpcoming(parse(user), NOW), true);
  assert.equal(isIndexable(parse({ ...user, reviewed: { booleanValue: true } }), NOW), true);
  assert.equal(isIndexable(parse({ ...user, reviewed: s('true') }), NOW), false);
  assert.equal(isIndexable(parse({ ...full, status: s('hidden') }), NOW), false);
});

test('hidden, unknown and unusable documents are not shown', () => {
  assert.equal(isVisible(parse({})), true);
  assert.equal(isVisible(parse({ status: s('cancelled') })), true);
  for (const status of ['hidden', 'draft', '']) assert.equal(isVisible(parse({ status: s(status) })), false);
  assert.equal(isVisible(parse({ status: { nullValue: null } })), false);
  assert.equal(parseEvent(doc({ title: s('  ') })), null);
  assert.equal(parseEvent(doc({}, 'a b')), null);
});

test('hostile values', () => {
  const e = parse({
    ...full, title: s('</script><script>alert(1)</script>'), timezone: s('Mars/Base'),
    imageUrl: s('javascript:alert(1)'), externalUrl: s('javascript:alert(1)'), startAt: i(START),
  });
  assert.equal(e.imageUrl, null);
  assert.equal(e.externalUrl, null);
  assert.equal(e.timezone, 'America/Los_Angeles');
  assert.match(eventSlug(e), /^[a-z0-9-]+-AbCdEfGhIjKlMnOpQrSt$/);
  const json = jsonForScript(eventJsonLd(e, 'https://example.com/'));
  assert.ok(!json.includes('<'));
  assert.equal(JSON.parse(json).name, e.title);
  assert.equal(parse({ startAt: i(9e15) }).startAt, null);
});

test('JSON-LD needs start, place and city', () => {
  assert.ok(eventJsonLd(parse(full), 'x'));
  assert.equal(eventJsonLd(parse({ ...full, venueName: s('') }), 'x'), null);
  assert.equal(eventJsonLd(parse({ ...full, city: s('') }), 'x'), null);
});
