import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import jsqr from 'jsqr';
import { encode } from 'uqr';
import { contrast } from '../src/lib/color.ts';
import { EVENT_TYPES } from '../src/lib/event-types.ts';
import { patternColor } from '../src/lib/flyer/backgrounds.ts';
import { contentOf, firstSentence, flyerUrl, MAX_BADGE, SUGGESTIONS, type Facts } from '../src/lib/flyer/content.ts';
import { pdfOf } from '../src/lib/flyer/export.ts';
import { FIRST, FORMATS, TEMPLATES, type Template } from '../src/lib/flyer/templates.ts';
import { picturePath } from '../src/lib/pictures.ts';

const jsQR = ((jsqr as unknown as { default?: unknown }).default ?? jsqr) as typeof import('jsqr').default;
const NOW = Date.UTC(2026, 11, 16);
const plain = (text: string) => text.replaceAll(' ', ' ');
const facts = (more: Partial<Facts> = {}): Facts => ({
  title: 'Community Yard Sale', type: 'yard-sale', start: Date.UTC(2027, 0, 16, 15), end: Date.UTC(2027, 0, 16, 21),
  timed: true, timezone: 'America/Los_Angeles', venue: 'Bucklin Park', street: '800 S 8th St', city: 'El Centro, CA',
  details: '', price: 0, priceText: '', ...more,
});

test('ten templates, with three or four color sets that can be read', () => {
  const all = Object.entries(TEMPLATES) as [string, Template][];
  assert.equal(all.length, 10);
  for (const [id, { palettes, backgrounds }] of all) {
    assert.ok(palettes.length >= 3 && palettes.length <= 4, id);
    assert.equal(new Set(palettes.map((p) => p.name)).size, palettes.length, id);
    assert.ok(backgrounds.length >= 2, id);
    for (const p of palettes) {
      const at = (a: string, b: string, least: number, what: string) =>
        assert.ok(contrast(a, b) >= least, `${id} ${p.name}, ${what}: ${contrast(a, b).toFixed(2)}`);
      for (const back of [p.back, patternColor(p)]) {
        at(p.ink, back, 4.5, 'text');
        at(p.soft, back, 4.5, 'secondary text');
      }
      at(p.onAccent, p.accent, 4.5, 'text on the strong color');
      // Large letters need 3; the small ones in this color are in these four.
      at(p.accent, p.back, ['photo', 'classic', 'faith', 'opening'].includes(id) ? 4.5 : 1.5, 'strong color');
      if (['photo', 'classic', 'faith'].includes(id)) at(p.accent, patternColor(p), 3.6, 'strong color on the pattern');
      if (['night', 'sports', 'fiesta'].includes(id)) at(p.accent, patternColor(p), 3, 'date or title');
      // The title of "Night" can go over the circle, and that of "Sports" over the band.
      if (id === 'night') at(p.ink, p.accent, 2.9, 'title on the circle');
      if (id === 'sports') for (const color of [p.ink, p.accent, p.soft]) at(color, p.panel, 4.5, 'text on the band');
      // Cameras need a dark code on white.
      at(p.ink === '#FFFFFF' ? p.back : p.ink, '#FFFFFF', 4.5, 'code');
    }
  }
  for (const type of Object.keys(EVENT_TYPES)) assert.ok(FIRST[type as keyof typeof FIRST] in TEMPLATES, type);
});

test('what a flyer says in English and Spanish', () => {
  const en = contentOf(facts(), 'en', '', NOW);
  assert.deepEqual(
    [en.shortDate, en.longDate, en.time, en.startTime, en.label, en.badge, en.address].map(plain),
    ['Sat, Jan 16', 'Saturday, January 16', '7 AM – 1 PM', '7 AM', 'Yard sale', 'Free entry', '800 S 8th St, El Centro, CA'],
  );
  const es = contentOf(facts({ price: 5 }), 'es', 'Hoy', NOW);
  assert.deepEqual(
    [es.shortDate, es.longDate, es.time, es.label, es.badge, es.scan].map(plain),
    ['Sáb 16 ene', 'Sábado 16 de enero', '7:00 AM – 1:00 PM', 'Venta de garaje', '$5 · Hoy', 'Escanea para ver detalles'],
  );
  assert.equal(plain(contentOf(facts(), 'en', 'Free', NOW).badge), 'Free');
  assert.equal(plain(contentOf(facts({ price: 12.5 }), 'en', '', NOW).badge), '$12.50');
  assert.equal(contentOf(facts({ price: null }), 'en', '', NOW).badge, '');
  // Another year is said; a late end is not another day; a weekend is.
  assert.match(contentOf(facts({ start: Date.UTC(2028, 0, 16, 15), end: null }), 'en', '', NOW).shortDate, /2028/);
  assert.equal(plain(contentOf(facts({ end: Date.UTC(2027, 0, 17, 9) }), 'en', '', NOW).shortDate), 'Sat, Jan 16');
  assert.equal(plain(contentOf(facts({ end: Date.UTC(2027, 0, 17, 21) }), 'en', '', NOW).shortDate), 'Sat, Jan 16 – Sun, Jan 17');
  assert.equal(contentOf(facts({ start: null, end: null, timed: false }), 'en', '', NOW).time, '');
  assert.equal(contentOf(facts({ price: 150, priceText: '$150 MXN' }), 'es', '', NOW).badge, '$150 MXN');
  assert.equal(firstSentence('Come early. ' + 'x'.repeat(200)), 'Come early.');
  assert.equal(firstSentence('x'.repeat(200)), '');
  for (const words of Object.values(SUGGESTIONS).flat()) assert.ok(words.length <= MAX_BADGE, words);
});

test('the QR code opens the page of the event', () => {
  assert.equal(flyerUrl('x', 'es'), 'https://geteventfinder.com/es/e/?id=x');
  const url = flyerUrl('AbCdEfGhIjKlMnOpQrSt', 'en');
  const cells = encode(url, { ecc: 'M', border: 0 }).data;
  const [cell, edge] = [4, 16];
  const side = cells.length * cell + edge * 2;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  cells.forEach((row, r) => row.forEach((dark, c) => {
    if (!dark) return;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) pixels.fill(0, ((edge + r * cell + y) * side + edge + c * cell + x) * 4, ((edge + r * cell + y) * side + edge + c * cell + x) * 4 + 3);
  }));
  assert.equal(jsQR(pixels, side, side)?.data, 'https://geteventfinder.com/e/?id=AbCdEfGhIjKlMnOpQrSt');
});

test('sizes, and a PDF whose index is right', () => {
  assert.deepEqual(Object.values(FORMATS).map((f) => [f.width, f.height]), [[1080, 1350], [1080, 1080], [1080, 1920], [2550, 3300]]);
  const jpeg = new Uint8Array([255, 216, 1, 2, 3, 255, 217]);
  const pdf = Buffer.from(pdfOf(jpeg, 2550, 3300, 'Feria de niños (Ñ)')).toString('latin1');
  assert.match(pdf, /MediaBox \[0 0 612 792\]/); // 8.5 x 11 inches
  assert.match(pdf, /Width 2550 \/Height 3300/);
  const table = Number(pdf.match(/startxref\n(\d+)/)![1]);
  assert.equal(pdf.slice(table, table + 4), 'xref');
  const offsets = [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 6);
  offsets.forEach((at, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, at)));
});

test('each picture has its own file', () => {
  const [a, b] = [picturePath('https://x/o/1?token=a'), picturePath('https://x/o/1?token=b')];
  assert.match(a, /^\/pictures\/[0-9a-f]{16}\.jpg$/);
  assert.notEqual(a, b);
});

test('without a title, the example is in the language of the flyer, and so is everything else', () => {
  const example = facts({ title: '' });
  assert.equal(contentOf(example, 'en', '', NOW).title, 'Your event');
  assert.equal(contentOf(example, 'es', '', NOW).title, 'Tu evento');
  // The same in both languages: the names of places and the time.
  const same = ['city', 'venue', 'address', 'details', 'startTime', 'time', 'day'];
  for (const type of Object.keys(EVENT_TYPES) as (keyof typeof EVENT_TYPES)[]) {
    const [en, es] = (['en', 'es'] as const).map((l) => Object.entries(contentOf(facts({ title: '', type }), l, '', NOW)));
    for (const [i, [name, value]] of en.entries()) {
      if (!same.includes(name) && type !== 'festival') assert.notEqual(value, es[i][1], `${type}: ${name}`);
    }
  }
});
