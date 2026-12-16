import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { eventJsonLd, isIndexable, isValidId, parseEventData } from '../src/lib/events.ts';
import { featuredLimit, isFeatured, lift, momentText, onSaleFrom, priceText, TOP, whyNot } from '../src/lib/featured.ts';
import { toFeed } from '../src/lib/feed.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse('2027-01-04T20:00:00Z');
const event = (more = {}) =>
  parseEventData('abcdefghijklmnopqrst', {
    title: 'Market', description: 'Stalls', status: 'published', source: 'curated', timezone: 'America/Los_Angeles',
    country: 'US', state: 'CA', city: 'El Centro', citySlug: 'el-centro-ca', eventType: 'market',
    startAt: now + 20 * DAY, endAt: now + 20 * DAY + 3 * HOUR, ...more,
  })!;

test('featured: a moment in the future and a published event, and it ends on its own', () => {
  const e = event({ featuredUntil: now + DAY });
  assert.ok(isFeatured(e, now));
  assert.ok(!isFeatured(e, now + DAY));
  assert.ok(!isFeatured(event(), now));
  for (const status of ['hidden', 'cancelled']) assert.ok(!isFeatured(event({ status, featuredUntil: now + DAY }), now));
  assert.equal(toFeed(event({ status: 'cancelled', featuredUntil: now + DAY })).featuredUntil, null);
  // What the old fields of the app say does not count.
  assert.ok(!isFeatured(event({ isFeatured: true, featured: true, isPremium: true }), now));
  for (const bad of ['soon', true, null, {}]) assert.equal(event({ featuredUntil: bad }).featuredUntil, null);
});

test('the first ones go to the top in the order they had, and the rest stays', () => {
  const list = [['a', 0], ['b', 5], ['c', 0], ['d', 9], ['e', 9], ['f', 1]] as [string, number][];
  const names = (at: number) => lift(list, at, (x) => x[1]).map((x) => x[0]).join('');
  assert.equal(TOP, 2);
  assert.equal(names(2), 'bdacef');
  assert.equal(names(6), 'deabcf');
  assert.equal(names(9), 'abcdef');
});

test('until the event ends, and seven days at most', () => {
  assert.equal(featuredLimit(event(), now), now + 7 * DAY);
  assert.equal(featuredLimit(event({ startAt: now + 2 * DAY, endAt: now + 2 * DAY + HOUR }), now), now + 2 * DAY + HOUR);
});

test('which events can be bought a place', () => {
  const at = (start: number, end: number, more = {}) => event({ startAt: now + start, endAt: now + end, ...more });
  const inside = at(5 * DAY, 5 * DAY + HOUR);
  assert.equal(whyNot(inside, now), null);
  assert.equal(whyNot(event({ status: 'hidden' }), now), 'hidden');
  assert.equal(whyNot(event({ status: 'cancelled' }), now), 'cancelled');
  assert.equal(whyNot(event({ startAt: now - DAY, endAt: now - DAY + HOUR }), now), 'past');
  assert.equal(whyNot(event({ featuredUntil: now + DAY }), now), 'already');
  assert.equal(whyNot(event({ startAt: now + 5 * HOUR, endAt: now + 7 * HOUR }), now), 'soon');
  // The place of before is over: it can have another.
  assert.equal(whyNot(event({ startAt: now + 5 * DAY, endAt: now + 5 * DAY + HOUR, featuredUntil: now - DAY }), now), null);
  // From seven days before it starts.
  assert.equal(whyNot(event(), now), 'early');
  assert.equal(onSaleFrom(event()), now + 13 * DAY);
  assert.equal(whyNot(at(7 * DAY, 7 * DAY + HOUR), now), null);
  assert.equal(whyNot(at(7 * DAY + 1, 7 * DAY + HOUR), now), 'early');
  // Until a day before it ends, also when it has started.
  assert.equal(whyNot(at(20 * HOUR, 24 * HOUR), now), 'soon');
  assert.equal(whyNot(at(20 * HOUR, 24 * HOUR + 1), now), null);
  assert.equal(whyNot(at(-DAY, 3 * DAY), now), null);
});

test('it does not change what search engines get', () => {
  const [plain, paid] = [event(), event({ featuredUntil: now + DAY })];
  assert.equal(isIndexable(paid, now), isIndexable(plain, now));
  assert.deepEqual(eventJsonLd(paid, 'https://x.test/e'), eventJsonLd(plain, 'https://x.test/e'));
  const notReviewed = { source: 'user', reviewed: false };
  assert.equal(isIndexable(event({ ...notReviewed, featuredUntil: now + DAY }), now), false);
});

test('price and moments in both languages', () => {
  assert.equal(priceText('en'), '$5');
  assert.equal(priceText('es'), '$5 USD');
  assert.match(momentText(now, event(), 'en'), /^Jan 4, 2027, 12:00.PM$/);
  assert.match(momentText(now, event(), 'es'), /ene/);
});

test('our ids are what Stripe takes as client_reference_id', () => {
  for (const id of ['a'.repeat(129), 'a b', 'a/b', 'ñ', 'a.b', '']) assert.ok(!isValidId(id), id);
  assert.ok(isValidId('Ab9_-cdefghijklmnopq'));
});
