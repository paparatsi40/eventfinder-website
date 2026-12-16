import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DICTIONARIES } from '../src/i18n/all.ts';
import { LANGS, localPath, t } from '../src/i18n/index.ts';
import { ACTIVE_COUNTRIES, countryIn, COUNTRIES, localeOf } from '../src/lib/countries.ts';
import { EVENT_TYPES } from '../src/lib/event-types.ts';
import { formatDate, formatPrice, formatShort, formatTime, formatWhere, livePath, lookOf, parseEventData, revisionOf } from '../src/lib/events.ts';
import { toFeed } from '../src/lib/feed.ts';
import { BACKGROUND_NAMES } from '../src/lib/flyer/backgrounds.ts';
import { FORMATS, TEMPLATES } from '../src/lib/flyer/templates.ts';

const flat = (o: object): [string, string][] =>
  Object.entries(o).flatMap(([section, texts]) => Object.entries(texts as Record<string, string>).map(([k, v]): [string, string] => [`${section}.${k}`, v]));
const [en, es] = [flat(DICTIONARIES.en), flat(DICTIONARIES.es)];
const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

test('both dictionaries have the same texts, with the same places to fill in', () => {
  assert.deepEqual(es.map(([k]) => k).sort(), en.map(([k]) => k).sort());
  const spanish = new Map(es);
  for (const [key, text] of en) {
    assert.ok(text.trim() && spanish.get(key)!.trim(), `${key} is empty`);
    assert.equal(holes(spanish.get(key)!), holes(text), key);
  }
});

test('no text was left in English', () => {
  // Words that are the same in both languages.
  const same = ['Festival', 'Error', 'Flyer', 'Flyer: {facts}', 'Fiesta', '4:5', '1:1', '9:16'];
  const spanish = new Map(es);
  for (const [key, text] of en) if (!same.includes(text)) assert.notEqual(spanish.get(key), text, key);
  for (const [key, text] of es) {
    assert.doesNotMatch(text, /\b(the|your|you|and|with|please|click|event|events)\b/i, key);
    assert.doesNotMatch(text, /\b(usted|ustedes|vos|vosotros|podés|tenés|haced|coged|su correo|su cuenta)\b/i, key);
    assert.doesNotMatch(text, /^[^¿]*\?|^[^¡]*!/, `${key}: opening mark`);
  }
});

test('each name in the code has its text', () => {
  for (const lang of LANGS) {
    const { names, type } = DICTIONARIES[lang];
    const used = [
      ...Object.values(TEMPLATES).flatMap((x) => [x.name, ...x.palettes.map((p) => p.name)]),
      ...Object.values(BACKGROUND_NAMES), ...Object.values(FORMATS).flatMap((f) => [f.name, f.detail]),
    ];
    for (const name of used) assert.ok(name in names, `${lang} ${name}`);
    assert.deepEqual(Object.keys(type), Object.keys(EVENT_TYPES));
  }
});

test('the browser never loads both languages', () => {
  const files = (dir: string): string[] =>
    readdirSync(new URL(`../src/${dir}`, import.meta.url), { recursive: true }).map((f) => `${dir}/${String(f).replaceAll('\\', '/')}`);
  for (const f of files('lib').filter((f) => f.endsWith('.ts'))) {
    const code = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    if (f !== 'lib/load-events.ts') assert.doesNotMatch(code, /i18n\/(all|en|es)\.ts/, f);
  }
  for (const f of files('views')) {
    const scripts = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').split('<script>').slice(1).join('');
    assert.doesNotMatch(scripts, /i18n\/(all|en|es)\.ts/, f);
  }
});

const NOW = Date.parse('2026-12-15T20:00:00Z');
const event = (country: string, timezone: string, more = {}) =>
  parseEventData('id1', {
    title: 'A', startAt: Date.parse('2026-12-19T03:00:00Z'), endAt: Date.parse('2026-12-19T05:30:00Z'), timezone, country,
    city: 'X', state: 'CA', citySlug: 'x', venueName: 'V', price: 0, ...more,
  })!;
const clean = (text: string) => text.replace(/\s/g, ' ');

test('dates and times in each language, the way of each country', () => {
  const us = event('US', 'America/Los_Angeles');
  assert.equal(formatDate(us, 'en'), 'Fri, Dec 18, 2026');
  assert.equal(formatDate(us, 'es'), 'vie, 18 dic 2026');
  assert.equal(clean(formatTime(us, 'en')), '7:00 PM – 9:30 PM PST');
  assert.match(clean(formatTime(us, 'es')), /^7:00 p\. ?m\. – 9:30 p\. ?m\. PST$/);
  assert.equal(clean(formatShort(us, NOW, 'en')), 'Fri, Dec 18 · 7 PM');
  assert.match(clean(formatShort(us, NOW, 'es')), /^vie, 18 dic · 7 p\. ?m\.$/);
  const mx = event('MX', 'America/Tijuana', { state: 'BC', city: 'Mexicali' });
  assert.match(clean(formatTime(mx, 'es')), /^7:00 p\. ?m\. – 9:30 p\. ?m\. PST$/);
  assert.equal(formatWhere(mx, 'es'), 'V · Mexicali, BC, México');
  assert.equal(formatDate(event('AU', 'Australia/Sydney'), 'en'), 'Sat, 19 Dec 2026');
  assert.match(clean(formatTime(event('AU', 'Australia/Sydney'), 'en')), /^2:00 pm – 4:30 pm AEDT$/i);
  const night = event('US', 'America/Los_Angeles', { endAt: Date.parse('2026-12-19T10:00:00Z') });
  assert.equal(clean(formatTime(night, 'en')), '7:00 PM – Dec 19, 2:00 AM PST');
  assert.match(clean(formatTime(night, 'es')), /^7:00 p\. ?m\. – 19 dic, 2:00 a\. ?m\. PST$/);
  assert.deepEqual([formatPrice(us, 'es'), formatPrice(event('MX', 'America/Tijuana', { priceText: '$50 MXN' }), 'es')], ['Gratis', '$50 MXN']);
  for (const c of ACTIVE_COUNTRIES) for (const lang of LANGS) assert.ok(Intl.DateTimeFormat.supportedLocalesOf(localeOf(c, lang)).length, c);
  for (const c of ACTIVE_COUNTRIES) {
    // "19" alone, where the day has 24 hours, would not be a time.
    assert.match(formatShort(event(c, COUNTRIES[c].zones[0]), NOW, 'es'), /· \d{1,2}(:\d\d|\s?[ap]\.?\s?m\.?)/i, c);
  }
});

test('the Spanish feed: its own links, names and words to search', () => {
  const e = event('US', 'America/Los_Angeles', { eventType: 'yard-sale' });
  const [a, b] = LANGS.map((lang) => toFeed(e, NOW, lang));
  assert.deepEqual([a.path, b.path], ['/event/a-id1/', '/es/event/a-id1/']);
  assert.equal(a.rev, b.rev);
  assert.ok(a.text.includes('yard sale') && b.text.includes('venta de garaje'));
  assert.equal(livePath('id1', 'es'), '/es/e/?id=id1');
  assert.equal(localPath('/', 'es'), '/es/');
  assert.equal(countryIn('GB', 'en') + countryIn('GB', 'es'), 'the United KingdomReino Unido');
  assert.equal(t('site.foundFor', { filter: 'x', n: 2 }, 'es'), 'Eventos encontrados para x: 2.');
});

test('a change of a card, and a change of anything else', () => {
  const [a, b, c] = [{}, { title: 'B' }, { description: 'New' }].map((more) => event('US', 'America/Los_Angeles', more));
  assert.notEqual(lookOf(a), lookOf(b));
  assert.equal(lookOf(a), lookOf(c));
  assert.notEqual(revisionOf(a), revisionOf(c));
});
