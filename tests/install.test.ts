import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { countVisit, deviceOf, isSafari, STARTUPS } from '../src/lib/devices.ts';
import { manifestOf } from '../src/lib/manifest.ts';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const AGENTS: [string, number, string, boolean][] = [
  [`${IOS} Version/18.5 Mobile/15E148 Safari/604.1`, 5, 'apple', true],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', 5, 'apple', true],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', 0, 'desktop', true],
  [`${IOS} CriOS/140.0.7339.39 Mobile/15E148 Safari/604.1`, 5, 'apple', false],
  [`${IOS} FxiOS/142.0 Mobile/15E148 Safari/605.1.15`, 5, 'apple', false],
  [`${IOS} Version/18.0 EdgiOS/139.0.3405.86 Mobile/15E148 Safari/604.1`, 5, 'apple', false],
  [`${IOS} Mobile/22F76 [FBAN/FBIOS;FBAV/520.0.0.38.101;FBBV/756351453;FBDV/iPhone15,3]`, 5, 'apple', false],
  [`${IOS} Mobile/22F76 Instagram 390.0.0.28.85 (iPhone15,3; iOS 18_5; es_MX)`, 5, 'apple', false],
  ['Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', 5, 'android', false],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', 10, 'desktop', false],
];

test('the device, and Safari among the browsers of iPhone', () => {
  for (const [agent, touch, device, safari] of AGENTS) {
    assert.equal(deviceOf(agent, touch), device, agent);
    assert.equal(isSafari(agent), safari, agent);
  }
});

test('a visit ends after half an hour without opening a page', () => {
  const at = (minutes: number) => 1_797_533_280_000 + minutes * 60_000;
  const first = countVisit(null, at(0));
  assert.equal(first.visits, 1);
  const same = countVisit(first.saved, at(29));
  assert.equal(same.visits, 1);
  assert.equal(countVisit(same.saved, at(58)).visits, 1);
  assert.equal(countVisit(same.saved, at(60)).visits, 2);
  for (const bad of ['', 'x', '2', '-3:5', '1.5:7']) assert.equal(countVisit(bad, at(0)).visits, 1, bad);
});

test('each language has its manifest, and it is the same app', () => {
  const [en, es] = [manifestOf('en'), manifestOf('es')];
  assert.deepEqual([en.id, en.scope, en.start_url, en.lang], ['/', '/', '/', 'en']);
  assert.deepEqual([es.id, es.scope, es.start_url, es.lang], ['/', '/', '/es/', 'es']);
  assert.notEqual(en.description, es.description);
  assert.deepEqual(en.shortcuts.map((s) => s.url), ['/post-your-event/', '/?near=1', '/flyer-maker/']);
  assert.deepEqual(es.shortcuts.map((s) => s.url), ['/es/post-your-event/', '/es/?near=1', '/es/flyer-maker/']);
});

test('a startup picture for each screen, without repeating any', () => {
  for (const key of ['media', 'size'] as const) assert.equal(new Set(STARTUPS.map((x) => x[key])).size, STARTUPS.length, key);
  assert.ok(STARTUPS.some((x) => x.size === '1170x2532' && x.media.includes('portrait')));
  assert.ok(STARTUPS.some((x) => x.size === '2732x2048' && x.media.includes('landscape')));
});
