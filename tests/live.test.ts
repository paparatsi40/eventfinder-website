import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent } from '../src/lib/events.ts';
import { toFeed } from '../src/lib/feed.ts';
import { loadUpcoming, mergeFeed } from '../src/lib/live.ts';

const NOW = Date.parse('2026-12-15T20:00:00Z');
const DAY = 86_400_000;
const doc = (id: string, days: number, more = {}) => ({
  name: `p/d/documents/events/${id}`,
  fields: {
    title: { stringValue: id }, date: { integerValue: String(NOW + days * DAY) },
    startAt: { integerValue: String(NOW + days * DAY) }, ...more,
  },
});
const answer = (body: unknown, status = 200) => {
  globalThis.fetch = async () => Response.json(body, { status });
};
const row = (document: object) => ({ document, readTime: 'x' });

test('live events: only upcoming and published, by date', async () => {
  const status = (stringValue: string) => ({ status: { stringValue } });
  answer([
    row(doc('late', 5)), row(doc('soon', 1)), row(doc('over', -2)), row(doc('hidden', 1, status('hidden'))),
    row(doc('cancelled', 1, status('cancelled'))), row(doc('app', 2, { startAt: { nullValue: null } })),
  ]);
  assert.deepEqual((await loadUpcoming(NOW)).map((e) => e.id), ['soon', 'app', 'late']);
  answer([{ readTime: 'x' }]);
  assert.deepEqual(await loadUpcoming(NOW), []);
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
  const merged = mergeFeed(built, [
    event('same'), event('counter', { views: { integerValue: '9' } }),
    event('changed', { title: { stringValue: 'New title' } }), event('new'),
  ]);
  assert.deepEqual(merged.map((e) => [e.title, e.path]), [
    ['same', '/event/same-same/'], ['counter', '/event/counter-counter/'],
    ['New title', '/e/?id=changed'], ['new', '/e/?id=new'],
  ]);
});
