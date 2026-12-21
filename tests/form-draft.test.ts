import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAFT_FIELDS, dropFormDraft, FORM_DRAFT_KEY, hasText, KEEP_MS, parseFormDraft, readFormDraft, writeFormDraft } from '../src/lib/form-draft.ts';

const NOW = Date.parse('2026-12-21T18:00:00Z');
const fields = { title: 'Feria', description: 'Trae silla', eventType: 'food', date: '2027-01-16', endDate: '', startTime: '09:00', endTime: '13:30', country: 'US', city: 'El Centro', state: 'CA', postalCode: '92243', timezone: 'America/Los_Angeles', venueName: 'Bucklin Park', address: '800 S 8th St', price: '$5' };
const spot = { key: '["Bucklin Park","800 S 8th St","El Centro","CA","US","92243"]', location: { coords: { lat: 32.7801, lng: -115.5712 }, approximate: false } };
const draft = { fields, paid: true, removeImage: false, ownZone: true, spot };

test('the draft of the form comes back as it was left, with the pin', () => {
  const kept = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
    configurable: true,
  });
  assert.equal(readFormDraft(NOW), null);
  writeFormDraft(draft, NOW);
  assert.deepEqual(readFormDraft(NOW + 60_000), { ...draft, at: NOW });
  assert.deepEqual(Object.keys(readFormDraft(NOW)!.fields), [...DRAFT_FIELDS]);
  // Seven days, and then it is taken away.
  assert.ok(readFormDraft(NOW + KEEP_MS - 1));
  assert.equal(readFormDraft(NOW + KEEP_MS), null);
  assert.equal(kept.has(FORM_DRAFT_KEY), false);
  writeFormDraft(draft, NOW);
  dropFormDraft();
  assert.equal(readFormDraft(NOW), null);
  delete (globalThis as { localStorage?: unknown }).localStorage;
  // Without storage the form works, without a draft.
  writeFormDraft(draft, NOW);
  assert.equal(readFormDraft(NOW), null);
  dropFormDraft();
});

test('only a draft of the form is read as one', () => {
  const saved = (more: object) => JSON.stringify({ ...draft, at: NOW, ...more });
  for (const bad of [null, '', '{', 'null', '[]', '"x"', saved({ at: 'x' }), saved({ at: NOW + 3_600_000 })]) assert.equal(parseFormDraft(bad, NOW), null, String(bad));
  const odd = parseFormDraft(saved({ fields: { title: 7, other: 'x', city: 'Brawley' }, paid: 'yes', spot: { key: 'k', location: { coords: { lat: 'a', lng: 1 } } } }), NOW)!;
  assert.deepEqual([odd.fields.title, odd.fields.city, 'other' in odd.fields, odd.paid, odd.spot], ['', 'Brawley', false, false, null]);
  for (const coords of [{ lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: Infinity, lng: 0 }, {}]) assert.equal(parseFormDraft(saved({ spot: { key: 'k', location: { coords } } }), NOW)!.spot, null);
  // A place that could not be put on the map has no position, and that is kept too.
  assert.deepEqual(parseFormDraft(saved({ spot: { key: 'k', location: { coords: null, approximate: true } } }), NOW)!.spot, { key: 'k', location: { coords: null, approximate: true } });
  assert.ok(hasText(fields) && hasText({ address: ' 1 Main St ' }));
  // The city that the form starts with is not something that the person wrote.
  assert.ok(!hasText({ city: 'El Centro', state: 'CA', country: 'US', eventType: '', title: '  ' }));
});
