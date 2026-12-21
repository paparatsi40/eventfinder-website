import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inAppOf } from '../src/lib/devices.ts';
import {
  add, citiesCsv, commitBody, COUNTERS, dayOf, daysCsv, emptyQueue, funnelOf, isCitySlug, lastDays, MAX_WRITES, mayCount,
  readQueue, share, sum, takeBatch, topCities, visitCounters, type Batch, type Queue,
} from '../src/lib/stats.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const AGENTS = {
  safari: `${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`,
  installedIphone: `${IPHONE} Mobile/15E148`,
  chromeIphone: `${IPHONE} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`,
  firefoxIphone: `${IPHONE} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`,
  facebookIphone: `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/489.0.0.60.109;FBBV/661324410;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBLC/es_LA;FBOP/5]`,
  instagramIphone: `${IPHONE} Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; es_MX; es; scale=3.00; 1179x2556; 665236837)`,
  tiktokIphone: `${IPHONE} Mobile/15E148 musical_ly_37.4.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/es Region/MX BytedanceWebview/d8a21c6`,
  whatsappIphone: `${IPHONE} Mobile/15E148 WhatsApp/2.24.24.78`,
  chrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  facebookAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0.0.66.81;]',
  instagramAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 Instagram 357.0.0.52.100 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; es_MX; 668443225)',
  tiktokAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 trill_370403 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/37.4.3 ByteLocale/es BytedanceWebview/d8a21c6',
  otherAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
};

test('which app a page is inside, and never a browser', () => {
  for (const name of ['safari', 'chromeIphone', 'firefoxIphone', 'chrome', 'samsung', 'firefoxAndroid', 'windows', 'mac'] as const) {
    assert.equal(inAppOf(AGENTS[name]), null, name);
  }
  assert.equal(inAppOf(AGENTS.facebookIphone), 'facebook');
  assert.equal(inAppOf(AGENTS.facebookAndroid), 'facebook');
  assert.equal(inAppOf(AGENTS.instagramIphone), 'instagram');
  assert.equal(inAppOf(AGENTS.instagramAndroid), 'instagram');
  assert.equal(inAppOf(AGENTS.tiktokIphone), 'tiktok');
  assert.equal(inAppOf(AGENTS.tiktokAndroid), 'tiktok');
  assert.equal(inAppOf(AGENTS.whatsappIphone), 'whatsapp');
  assert.equal(inAppOf(AGENTS.otherAndroid), 'other');
  // The installed website of an iPhone has the name of a page inside an app.
  assert.equal(inAppOf(AGENTS.installedIphone), 'other');
  assert.equal(inAppOf(AGENTS.installedIphone, true), null);
  assert.equal(inAppOf(AGENTS.facebookIphone, true), null);
  // Every page carries it alone, without the rest of the file.
  const alone = new Function(`return ${inAppOf.toString()}`)() as typeof inAppOf;
  for (const agent of Object.values(AGENTS)) assert.equal(alone(agent), inAppOf(agent), agent);
});

test('what a visit adds, and who is not counted', () => {
  const b = (agent: string, more = {}) => ({ agent, touchPoints: /iPhone|Android/.test(agent) ? 5 : 0, ...more });
  assert.deepEqual(visitCounters(b(AGENTS.safari), false, 'es', true), ['visits', 'visitors', 'ios', 'es']);
  assert.deepEqual(visitCounters(b(AGENTS.safari), false, 'es', false), ['visits', 'ios', 'es']);
  assert.deepEqual(visitCounters(b(AGENTS.installedIphone), true, 'en', true), ['visits', 'visitors', 'ios', 'installed', 'en']);
  assert.deepEqual(visitCounters(b(AGENTS.chrome), false, 'en', false), ['visits', 'android', 'en']);
  assert.deepEqual(visitCounters(b(AGENTS.windows), true, 'en', false), ['visits', 'desktop', 'installed', 'en']);
  assert.deepEqual(visitCounters(b(AGENTS.instagramAndroid), false, 'es', false), ['visits', 'android', 'es', 'inApp', 'inInstagram']);
  assert.deepEqual(visitCounters(b(AGENTS.facebookIphone), false, 'es', false), ['visits', 'ios', 'es', 'inApp', 'inFacebook']);
  assert.deepEqual(visitCounters(b(AGENTS.otherAndroid), false, 'en', false), ['visits', 'android', 'en', 'inApp']);
  // An iPad says that it is a Mac.
  assert.deepEqual(visitCounters({ agent: AGENTS.mac, touchPoints: 5 }, false, 'en', false), ['visits', 'ios', 'en']);
  for (const list of Object.values(AGENTS)) for (const c of visitCounters(b(list), false, 'en', true)) assert.ok(COUNTERS.includes(c));

  assert.ok(mayCount(b(AGENTS.safari)));
  assert.ok(mayCount(b(AGENTS.windows, { doNotTrack: 'unspecified', globalPrivacyControl: false, webdriver: false })));
  assert.ok(mayCount(b(AGENTS.windows, { doNotTrack: null })));
  assert.ok(!mayCount(b(AGENTS.windows, { doNotTrack: '1' })));
  assert.ok(!mayCount(b(AGENTS.windows, { globalPrivacyControl: true })));
  assert.ok(!mayCount(b(AGENTS.windows, { webdriver: true })));
  for (const robot of [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'facebookexternalhit/1.1', 'WhatsApp/2.23.20.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11; moto g power) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0) Chrome/116 Safari/537.36', 'curl/8.4.0',
  ]) {
    assert.ok(!mayCount(b(robot)), robot);
  }
});

test('the day is the one of UTC', () => {
  assert.equal(dayOf(Date.parse('2026-12-17T23:59:59Z')), '2026-12-17');
  assert.equal(dayOf(Date.parse('2026-12-17T16:30:00-08:00')), '2026-12-18');
});

test('what waits goes together, each counter once in a sending', () => {
  let queue = emptyQueue();
  for (const name of ['visits', 'visitors', 'ios', 'es'] as const) queue = add(queue, name);
  queue = add(queue, 'cityViews', 'el-centro-ca');
  const first = takeBatch(queue, MAX_WRITES)!;
  assert.deepEqual(first.counters, ['visits', 'visitors', 'ios', 'es', 'cityViews']);
  assert.deepEqual([first.cities, first.writes, first.left], [['el-centro-ca'], 2, emptyQueue()]);
  assert.equal(takeBatch(first.left, MAX_WRITES), null);

  // A visit to the home page: one document.
  assert.equal(takeBatch(add(add(emptyQueue(), 'visits'), 'en'), MAX_WRITES)!.writes, 1);

  // Three pages of events and a click: three sendings, because a counter goes up by one.
  let later: Queue = emptyQueue();
  for (const name of ['eventViews', 'eventViews', 'directions', 'eventViews'] as const) later = add(later, name);
  assert.deepEqual(later.counts, { eventViews: 3, directions: 1 });
  const sent: Batch[] = [];
  for (let room = MAX_WRITES, b = takeBatch(later, room); b; room -= b.writes, b = takeBatch(b.left, room)) sent.push(b);
  assert.deepEqual(sent.map((b) => b.counters), [['eventViews', 'directions'], ['eventViews'], ['eventViews']]);

  // No more than what a visit may write.
  let many: Queue = emptyQueue();
  for (let i = 0; i < 20; i++) many = add(many, 'eventViews', i % 2 ? 'mexicali-bc' : 'el-centro-ca');
  let written = 0;
  for (let b = takeBatch(many, MAX_WRITES); b; b = takeBatch(b.left, MAX_WRITES - written)) written += b.writes;
  assert.equal(written, MAX_WRITES);
  assert.equal(takeBatch(many, 0), null);
  assert.deepEqual(takeBatch(many, 1)!.cities, []);

  // What is not a city of the website is not sent.
  assert.deepEqual(add(emptyQueue(), 'cityViews', '../users/x').cities, {});
  for (const slug of ['El-Centro', 'a b', '', 'a--b', '-a', 'x'.repeat(81)]) assert.ok(!isCitySlug(slug), slug);
});

test('only what the rules accept leaves the browser', () => {
  assert.deepEqual(readQueue(null), emptyQueue());
  assert.deepEqual(readQueue('{{'), emptyQueue());
  assert.deepEqual(
    readQueue(JSON.stringify({ counts: { visits: 2, uid: 1, es: -1, en: 'x', ios: 1.5 }, cities: { 'el-centro-ca': 1, 'A B': 3 }, who: 'me' })),
    { counts: { visits: 2 }, cities: { 'el-centro-ca': 1 } },
  );
  const body = commitBody('projects/p/databases/(default)', '2026-12-17', { counters: ['visits', 'es'], cities: ['el-centro-ca'] });
  assert.deepEqual(body, {
    writes: [
      {
        update: { name: 'projects/p/databases/(default)/documents/stats/2026-12-17', fields: {} },
        updateMask: { fieldPaths: [] },
        updateTransforms: [
          { fieldPath: 'visits', increment: { integerValue: '1' } },
          { fieldPath: 'es', increment: { integerValue: '1' } },
        ],
      },
      {
        update: { name: 'projects/p/databases/(default)/documents/stats/2026-12-17/cities/el-centro-ca', fields: {} },
        updateMask: { fieldPaths: [] },
        updateTransforms: [{ fieldPath: 'views', increment: { integerValue: '1' } }],
      },
    ],
  });
  // Numbers and names of the list: nothing else can be in it.
  assert.doesNotMatch(JSON.stringify(body), /Mozilla|uid|"stringValue"|doubleValue/);
});

test('the code that counts reads nothing about the person', () => {
  const code = ['count.ts', 'stats.ts'].map((f) => readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8')).join('');
  assert.doesNotMatch(code, /document\.cookie|geolocation|currentUser|\.uid\b|referrer|screen\.|deviceMemory|hardwareConcurrency|indexedDB/);
  // And the service worker leaves alone what is not a GET of the website: it neither keeps nor repeats it.
  const worker = readFileSync(new URL('../src/lib/service-worker.js', import.meta.url), 'utf8');
  assert.match(worker, /if \(request\.method !== 'GET' \|\| url\.origin !== location\.origin\) return;/);
  assert.doesNotMatch(worker, /BackgroundSync|addEventListener\('sync'|googleapis/i);
});

test('the numbers of the administrators', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const days = lastDays(
    [
      { day: '2026-12-17', counts: { visits: 10, visitors: 8, published: 1, flyerDownloads: 2, flyerShares: 1, installs: 1 }, cities: { 'el-centro-ca': 3 } },
      { day: '2026-12-15', counts: { visits: 5, visitors: 4, es: 5 }, cities: { 'mexicali-bc': 4, 'el-centro-ca': 2 } },
      { day: '2026-11-01', counts: { visits: 99 }, cities: {} },
    ],
    now,
    30,
  );
  assert.equal(days.length, 30);
  assert.deepEqual(days.slice(0, 3).map((d) => [d.day, d.counts.visits ?? 0]), [['2026-12-17', 10], ['2026-12-16', 0], ['2026-12-15', 5]]);
  assert.equal(days.at(-1)!.day, '2026-11-18');
  assert.deepEqual(sum(days.slice(0, 1)), days[0].counts);
  assert.deepEqual(sum(days), { visits: 15, visitors: 12, es: 5, published: 1, flyerDownloads: 2, flyerShares: 1, installs: 1 });
  assert.deepEqual(topCities(days), [['el-centro-ca', 5], ['mexicali-bc', 4]]);
  assert.deepEqual(topCities(days.slice(0, 1)), [['el-centro-ca', 3]]);
  assert.deepEqual(funnelOf(sum(days)), [12, 1, 3, 1]);
  assert.deepEqual([share(3, 12), share(1, 0), share(0, 5)], ['25.0%', '', '0.0%']);
  const rows = daysCsv(days).split('\r\n');
  assert.equal(rows[0], `day_utc,${COUNTERS.join(',')}`);
  assert.equal(rows.length, 32);
  assert.match(rows[1], /^2026-12-17,10,8,(\d+,)*\d+$/);
  assert.equal(rows[1].split(',').length, COUNTERS.length + 1);
  assert.equal(citiesCsv(days), 'day_utc,city,views\r\n2026-12-17,el-centro-ca,3\r\n2026-12-15,el-centro-ca,2\r\n2026-12-15,mexicali-bc,4\r\n');
});
