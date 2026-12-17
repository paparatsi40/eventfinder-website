import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { parseEventData, type SiteEvent } from '../src/lib/events.ts';
import { toFeed } from '../src/lib/feed.ts';
import { cardLook, datesMark, groupDates, moreDates, otherDates, readDates } from '../src/lib/repeats.ts';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 16, 20);

const event = (id: string, days: number, more: Record<string, unknown> = {}): SiteEvent =>
  parseEventData(id, {
    title: 'Farmers Market', venueName: 'Plaza', address: '165 S Plaza St', city: 'Brawley', state: 'CA', citySlug: 'brawley-ca',
    startAt: NOW + days * DAY, date: NOW + days * DAY, source: 'curated', externalUrl: 'https://news.example.com/a', ...more,
  })!;
const ids = (events: SiteEvent[]) => groupDates(events, NOW).map((x) => [x.event, ...x.others].map((e) => e.id).join('+'));

test('the same event on several dates is one entry, where its next date is', () => {
  assert.deepEqual(ids([event('a', 1), event('x', 2, { title: 'Jazz' }), event('b', 3), event('c', 8)]), ['a+b+c', 'x']);
});

test('the title, the place and the origin must be the same', () => {
  for (const other of [
    { title: 'Farmers Market 2' }, { venueName: 'Park' }, { address: '1 Main St' }, { city: 'Holtville' },
    { externalUrl: 'https://other.example.com/a' }, { externalUrl: '' }, { source: 'user', organizerId: 'u1' },
  ]) assert.deepEqual(ids([event('a', 1), event('b', 2, other)]), ['a', 'b'], JSON.stringify(other));
  // What is written another way, another article of the same website, or another price, is not another event.
  for (const same of [{ title: ' farmers  MARKET ' }, { externalUrl: 'https://news.example.com/b' }, { priceText: '$5' }, { description: 'x' }])
    assert.deepEqual(ids([event('a', 1), event('b', 2, same)]), ['a+b'], JSON.stringify(same));
});

test('the events of people: only those of the same person', () => {
  const by = (id: string, organizerId?: string) => event(id, 1, { source: 'user', organizerId, externalUrl: `https://t.example.com/${id}` });
  assert.deepEqual(ids([by('a', 'u1'), by('b', 'u2'), by('c', 'u1'), by('d'), by('e')]), ['a+c', 'b', 'd', 'e']);
  assert.ok(!JSON.stringify(toFeed(by('a', 'secret-uid'))).includes('secret-uid'));
});

test('without a place nothing is put together; the old events have theirs in one text', () => {
  const none = { venueName: '', address: '' };
  assert.deepEqual(ids([event('a', 1, none), event('b', 2, none)]), ['a', 'b']);
  const old = { title: 'Jazz', organizerId: 'u1', date: NOW };
  const [a, b] = [parseEventData('a', { ...old, location: 'Park' })!, parseEventData('b', { ...old, location: 'Park', date: NOW + DAY })!];
  assert.deepEqual(ids([a, b]), ['a+b']);
});

test('a featured date is on its own, and goes back when its time is over', () => {
  const list = (until: number) => [event('a', 1), event('b', 2, { featuredUntil: until }), event('c', 3)];
  assert.deepEqual(ids(list(NOW + DAY)), ['a+c', 'b']);
  assert.deepEqual(ids(list(NOW - DAY)), ['a+b+c']);
});

test('the same for what the search and the map use', () => {
  const feed = [event('a', 1), event('b', 2), event('c', 3, { featuredUntil: NOW + DAY })].map((e) => toFeed(e, NOW));
  assert.deepEqual(groupDates(feed, NOW).map((x) => [x.event.id, x.others.length]), [['a', 1], ['c', 0]]);
});

test('the page of an event: the other dates, the featured ones too', () => {
  const all = [event('a', 1), event('b', 2, { featuredUntil: NOW + DAY }), event('x', 2, { title: 'Jazz' }), event('c', 3)];
  assert.deepEqual(otherDates(all[1], all).map((e) => e.id), ['a', 'c']);
  assert.deepEqual(otherDates(all[2], all), []);
  const alone = event('z', 1, { venueName: '', address: '' });
  assert.deepEqual(otherDates(alone, [alone, event('y', 1, { venueName: '', address: '' })]), []);
});

test('texts and marks', () => {
  assert.deepEqual([0, 1, 3].map((n) => moreDates(n, 'en')), ['', '+1 more date', '+3 more dates']);
  assert.deepEqual([1, 3].map((n) => moreDates(n, 'es')), ['+1 fecha más', '+3 fechas más']);
  const [a, b] = [event('a', 1), event('b', 2)];
  assert.notEqual(cardLook(a, 1), cardLook(a, 2));
  const [dates] = groupDates([a, b], NOW);
  assert.deepEqual(readDates(datesMark(dates)), [{ id: 'a', day: a.legacyDate }, { id: 'b', day: b.legacyDate }]);
  assert.deepEqual(readDates(), []);
});
