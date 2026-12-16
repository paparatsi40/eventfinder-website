import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropDraft, readDraft, writeDraft } from '../src/lib/flyer/draft.ts';
import { MAX_ZOOM, moved, placed, readFraming, whole, zoomed, type Framing } from '../src/lib/flyer/framing.ts';

const tall = { width: 600, height: 1800 };
const wide = { width: 2400, height: 700 };
const places = [{ width: 540, height: 300 }, { width: 540, height: 184 }, { width: 540, height: 480 }, { width: 92, height: 92 }];
const auto: Framing = { x: 0.5, y: 0.25, zoom: 1 };

/** Nothing empty inside the place. */
function fills(picture: typeof tall, place: typeof tall, framing: Framing) {
  const { left, top, width, height } = placed(picture, place, framing);
  assert.ok(left <= 1e-9 && top <= 1e-9 && left + width >= place.width - 1e-9 && top + height >= place.height - 1e-9, JSON.stringify(framing));
  assert.ok(Math.abs(width / height - picture.width / picture.height) < 1e-6);
}

test('the picture always fills its place, whatever is done with it', () => {
  for (const picture of [tall, wide, { width: 500, height: 500 }]) {
    for (const place of places) {
      let framing = auto;
      fills(picture, place, framing);
      for (let i = 0; i < 300; i++) {
        framing = i % 3 === 0
          ? zoomed(picture, place, framing, framing.zoom * (0.5 + ((i * 7) % 11) / 8))
          : moved(picture, place, framing, ((i * 37) % 400) - 200, ((i * 53) % 400) - 200);
        assert.ok(framing.zoom >= 1 && framing.zoom <= MAX_ZOOM);
        for (const other of places) fills(picture, other, framing); // Also after changing the format.
      }
    }
  }
});

test('the whole picture is seen, as large as its place allows', () => {
  for (const picture of [tall, wide, { width: 500, height: 500 }, { width: 20, height: 10 }]) {
    for (const place of places) {
      const { left, top, width, height } = whole(picture, place);
      assert.ok(left >= 0 && top >= 0 && left + width <= place.width + 1e-9 && top + height <= place.height + 1e-9);
      assert.ok(Math.min(left, top) < 1e-9); // It touches two sides, and is in the middle.
      assert.ok(Math.abs(left * 2 + width - place.width) < 1e-9 && Math.abs(top * 2 + height - place.height) < 1e-9);
      assert.ok(Math.abs(width / height - picture.width / picture.height) < 1e-6);
    }
  }
});

test('the picture follows the hand, and stops at its edges', () => {
  const place = places[0];
  const before = placed(tall, place, auto);
  const after = placed(tall, place, moved(tall, place, auto, 30, -50));
  assert.ok(Math.abs(after.top - before.top + 50) < 1e-6);
  assert.equal(after.left, before.left); // As wide as the place: nowhere to go.
  assert.equal(Math.abs(placed(tall, place, moved(tall, place, auto, 0, 5000)).top), 0);
});

test('the zoom keeps what is in the middle', () => {
  const place = places[0];
  const middle = (f: Framing) => {
    const p = placed(wide, place, f);
    return [(place.width / 2 - p.left) / p.width, (place.height / 2 - p.top) / p.height];
  };
  const start = { x: 0.4, y: 0.5, zoom: 1.5 };
  const [a, b] = [middle(start), middle(zoomed(wide, place, start, 3))];
  a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 1e-6));
  const there = zoomed(wide, place, zoomed(wide, place, start, 3), 1.5);
  assert.ok(Math.abs(there.x - start.x) < 1e-6 && Math.abs(there.y - start.y) < 1e-6);
});

test('a saved framing', () => {
  assert.deepEqual(readFraming({ x: 2, y: -1, zoom: 99 }), { x: 1, y: 0, zoom: MAX_ZOOM });
  for (const bad of [null, undefined, 'x', {}, { x: 1, y: 'a', zoom: 1 }, { x: NaN, y: 0, zoom: 1 }]) assert.equal(readFraming(bad), null);
});

test('drafts: one for each event, for 30 days', async () => {
  const kept = new Map<string, string>();
  // Object.keys() of a real localStorage gives its keys.
  globalThis.localStorage = new Proxy({} as Storage, {
    get: (_, name) =>
      name === 'getItem' ? (k: string) => kept.get(k) ?? null
      : name === 'setItem' ? (k: string, v: string) => kept.set(k, v)
      : name === 'removeItem' ? (k: string) => kept.delete(k) : undefined,
    ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  });
  const draft = (title: string) => ({ details: { title }, choices: { template: 'bold' }, framing: { event: null, upload: auto }, fits: { opening: 'fill' }, photo: true });
  writeDraft(null, draft('none'));
  writeDraft('a', draft('a'));
  writeDraft('b', draft('b'));
  assert.deepEqual([null, 'a', 'b', 'c'].map((id) => readDraft(id)?.details.title), ['none', 'a', 'b', undefined]);
  assert.deepEqual(readDraft('a')!.framing, { event: null, upload: auto });
  assert.deepEqual(readDraft('a')!.fits, { opening: 'fill' });
  const { fits: _, ...older } = JSON.parse(kept.get('flyer:a')!);
  kept.set('flyer:a', JSON.stringify(older));
  assert.deepEqual(readDraft('a')!.fits, {}); // Drafts from before this choice.
  await dropDraft('a');
  assert.deepEqual([null, 'a', 'b'].map((id) => readDraft(id) !== null), [true, false, true]);
  kept.set('near', 'x');
  kept.set('flyer:bad', '{"at":');
  assert.equal(readDraft('b', Date.now() + 31 * 86_400_000), null);
  assert.deepEqual([...kept.keys()], ['near']); // Old and broken drafts are gone, and nothing else.
});
