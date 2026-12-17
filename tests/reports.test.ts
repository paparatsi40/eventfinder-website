import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '../src/i18n/en.ts';
import { CAUSES, mayReport, REASONS, rememberReport } from '../src/lib/reports.ts';

test('one report for each event in a browser, with a pause between them', () => {
  let kept: string | null = null;
  globalThis.localStorage = { getItem: () => kept, setItem: (_: string, value: string) => void (kept = value) } as unknown as Storage;
  const now = 1_800_000_000_000;
  assert.equal(mayReport('a', now), 'yes');
  rememberReport('a', now);
  assert.equal(mayReport('a', now + 1e12), 'already');
  assert.equal(mayReport('b', now + 59_000), 'wait');
  assert.equal(mayReport('b', now + 60_000), 'yes');
  assert.equal(mayReport('b', now - 5000), 'yes'); // The clock went back: never blocked for long.
  rememberReport('b', now + 60_000);
  assert.equal(mayReport('a', now + 1e12), 'already');
  kept = '{"events":5,"last":"x"}';
  assert.equal(mayReport('a', now), 'yes');
  kept = 'nonsense';
  assert.equal(mayReport('a', now), 'yes');
});

test('every reason has its name', () => {
  // "auto" is not offered to people: only the automatic check writes it.
  assert.deepEqual(Object.keys(en.reason).sort(), ['auto', ...REASONS].sort());
  for (const cause of CAUSES) assert.ok(en.admin[cause], cause);
});
