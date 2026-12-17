import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { parseEvent } from '../src/lib/events.ts';
import { toFeed } from '../src/lib/feed.ts';
import { forgetLive, loadUpcoming, MAX_READ, mergeFeed } from '../src/lib/live.ts';

const NOW = Date.parse('2026-12-15T20:00:00Z');
const DAY = 86_400_000;
const doc = (id: string, days: number, more = {}) => ({
  name: `p/d/documents/events/${id}`,
  fields: {
    title: { stringValue: id }, date: { integerValue: String(NOW + days * DAY) },
    startAt: { integerValue: String(NOW + days * DAY) }, ...more,
  },
});
/** The question about the events of several days. */
const isLong = (init?: RequestInit) => String(init?.body).includes('"orderBy":[{"field":{"fieldPath":"endDate"}');
const answer = (body: unknown, status = 200, long: unknown = [{ readTime: 'x' }]) => {
  globalThis.fetch = async (_url, init) => Response.json(isLong(init) ? long : body, { status });
};
const row = (document: object) => ({ document, readTime: 'x' });

test('live events: only upcoming and published, by date', async () => {
  const status = (stringValue: string) => ({ status: { stringValue } });
  answer([
    row(doc('late', 5)), row(doc('soon', 1)), row(doc('over', -2)), row(doc('hidden', 1, status('hidden'))),
    row(doc('cancelled', 1, status('cancelled'))), row(doc('app', 2, { startAt: { nullValue: null } })),
  ]);
  assert.deepEqual((await loadUpcoming(NOW)).events.map((e) => e.id), ['soon', 'app', 'late']);
  answer([{ readTime: 'x' }]);
  assert.deepEqual(await loadUpcoming(NOW), { events: [], until: null });
});

test('live events: an incomplete answer never looks like deleted events', async () => {
  answer({}, 500);
  await assert.rejects(loadUpcoming(NOW));
  answer([row(doc('a', 1)), { error: { code: 4 } }]);
  await assert.rejects(loadUpcoming(NOW));
  answer({ error: {} });
  await assert.rejects(loadUpcoming(NOW));
});

test('live and built events together: no duplicates, and links that work', () => {
  const event = (id: string, more = {}) => parseEvent(doc(id, 1, more))!;
  const built = ['same', 'counter', 'changed', 'deleted'].map((id) => toFeed(event(id)));
  const merged = mergeFeed(built, { until: null, events: [
    event('same'), event('counter', { views: { integerValue: '9' } }),
    event('changed', { title: { stringValue: 'New title' } }), event('new'),
  ] });
  assert.deepEqual(merged.map((e) => [e.title, e.path]), [
    ['same', '/event/same-same/'], ['counter', '/event/counter-counter/'],
    ['New title', '/e/?id=changed'], ['new', '/e/?id=new'],
  ]);
});

test('live events: with more than the limit, the days not reached stay as built', async () => {
  answer(Array.from({ length: MAX_READ }, (_, i) => row(doc(`e${i}`, i / 10))));
  const live = await loadUpcoming(NOW);
  const until = NOW + ((MAX_READ - 1) / 10) * DAY;
  assert.equal(live.until, until);
  const built = [['e3', 0.3], ['deleted', 2], ['same-day', (MAX_READ - 1) / 10], ['beyond', 30]] as const;
  const merged = mergeFeed(built.map(([id, days]) => toFeed(parseEvent(doc(id, days))!)), live);
  assert.equal(merged.length, MAX_READ + 2);
  assert.deepEqual(merged.slice(-2).map((e) => e.id), ['same-day', 'beyond']);
});

test('live events: the ones of several days that began before are there too', async () => {
  const end = (days: number) => ({ endAt: { integerValue: String(NOW + days * DAY) } });
  const fair = row(doc('fair', -10, end(20)));
  answer([row(doc('a', 2)), row(doc('both', 1, end(9)))], 200, [fair, row(doc('both', 1, end(9))), row(doc('over', -9, end(-1)))]);
  assert.deepEqual((await loadUpcoming(NOW)).events.map((e) => e.id), ['fair', 'both', 'a']);
  // When there are too many, what is missing is not taken for deleted.
  answer([row(doc('a', 2))], 200, Array.from({ length: MAX_READ }, (_, i) => row(doc(`f${i}`, -10, end(i + 1)))));
  assert.equal((await loadUpcoming(NOW)).until, 0);
});

test('live events: a city asks only for its own, and answers are kept five minutes', async () => {
  const store = new Map<string, string>();
  globalThis.sessionStorage = new Proxy({} as Storage, {
    get: (_, name) =>
      ({ getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k) })[name as string],
    ownKeys: () => [...store.keys()],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  });
  const asked: any[] = [];
  const place = (city: string, slug: string) => ({
    city: { stringValue: city }, state: { stringValue: 'CA' }, citySlug: { stringValue: slug },
  });
  globalThis.fetch = async (_url, init) => {
    if (isLong(init)) return Response.json([{ readTime: 'x' }]);
    asked.push(JSON.parse(String(init!.body)).structuredQuery);
    return Response.json([
      row(doc('new', 1, place('El Centro', 'el-centro-ca'))), row(doc('old', 2, place('El Centro', 'el-centro'))),
      row(doc('other', 2, { ...place('El Centro', 'el-centro'), state: { stringValue: 'TX' } })),
    ]);
  };
  const ids = async (now: number, city?: string) => (await loadUpcoming(now, city)).events.map((e) => e.id);
  assert.deepEqual(await ids(NOW, 'el-centro-ca'), ['new', 'old']);
  assert.deepEqual(
    asked[0].where.compositeFilter.filters[0].fieldFilter.value.arrayValue.values.map((v: any) => v.stringValue),
    ['el-centro-ca', 'el-centro'],
  );
  assert.equal(asked[0].limit, MAX_READ);
  await ids(NOW + 4 * 60_000, 'el-centro-ca');
  assert.equal(asked.length, 1);
  await ids(NOW + 6 * 60_000, 'el-centro-ca');
  assert.equal(asked.length, 2);
  // The home page has every event: a city does not need to ask again.
  await ids(NOW + 7 * 60_000);
  assert.deepEqual(await ids(NOW + 11.5 * 60_000, 'el-centro-ca'), ['new', 'old']);
  assert.equal(asked.length, 3);
  forgetLive();
  await ids(NOW + 11.5 * 60_000);
  assert.equal(asked.length, 4);
});
