import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLORS, TYPE_LOOKS } from '../src/lib/brand.ts';
import { contrast } from '../src/lib/color.ts';
import { EVENT_TYPES } from '../src/lib/event-types.ts';

test('colors: AA contrast for small text', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  const { yellow, ink, paper, white, muted, soft, error, focus } = COLORS;
  const pairs = [
    [ink, yellow], [ink, paper], [ink, white], [white, ink], [soft, ink], [muted, white], [muted, paper], [error, white],
    [error, paper], [yellow, ink], [focus, white],
    ...Object.values(TYPE_LOOKS).map((look) => [look.ink, look.background]),
  ];
  for (const [a, b] of pairs) assert.ok(contrast(a, b) >= 4.5, `${a} on ${b}: ${contrast(a, b).toFixed(2)}`);
});

test('colors: one for each type of event, all different', () => {
  assert.deepEqual(Object.keys(TYPE_LOOKS).sort(), Object.keys(EVENT_TYPES).sort());
  assert.equal(new Set(Object.values(TYPE_LOOKS).map((l) => l.background)).size, Object.keys(EVENT_TYPES).length);
});
