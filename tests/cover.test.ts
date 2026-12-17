import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { EVENT_TYPES, type EventType } from '../src/lib/event-types.ts';
import { parseEventData } from '../src/lib/events.ts';
import { coverSvg, flyerSvg, lookFor } from '../src/lib/flyer/cover.ts';
import { FIRST } from '../src/lib/flyer/templates.ts';

const TITLES = [
  'Open House', 'Feria Niño', 'Saturday Community Market and Food Truck', 'Mercado comunitario del sábado y antojitos',
  'Imperial Valley Community Holiday Concert, Craft Fair and Family Dance Night at the Plaza 1',
  'Gran concierto navideño, feria de artesanías y noche de baile familiar en la plaza de Ñandú',
  'Supercalifragilisticexpialidocious-otorrinolaringologia', '夏祭り 🎉 Фестиваль',
];
const types = Object.keys(EVENT_TYPES) as EventType[];
const ids = Array.from({ length: 400 }, (_, i) => createHash('sha1').update(String(i)).digest('hex').slice(0, 20));

/** The lines of text: where each one is and what it says. */
const linesOf = (svg: string) =>
  [...svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map(([, attributes, text]) => {
    const value = (name: string) => Number(attributes.match(new RegExp(` ${name}="([-\\d.]+)"`))?.[1] ?? 0);
    return { text, x: value('x'), y: value('y'), size: value('font-size'), width: value('textLength'), free: !attributes.includes('transform') };
  });

test('the whole title fits on the cover of every type, whatever its length', () => {
  for (const type of types) for (const title of TITLES) for (const id of ids.slice(0, 4)) {
    const lines = linesOf(coverSvg({ id, type, title, short: 'Dec 11 – Jan 6 · 5 PM – 11 PM' }));
    const said = lines.map((l) => l.text).join(' ').toLocaleUpperCase().replace(/\s/g, '');
    assert.ok(said.startsWith(title.toLocaleUpperCase().replace(/\s/g, '')), `${type}: ${said}`);
    for (const l of lines.filter((x) => x.free)) {
      assert.ok(l.x >= 20 && l.x + l.width <= 520 && l.y - l.size * 0.6 >= 0 && l.y <= 296, `${type}: ${JSON.stringify(l)}`);
      if (TITLES.indexOf(title) < 6) assert.ok(l.size >= 19, `${type}: ${l.size} for ${title}`);
    }
    for (const [i, l] of lines.entries()) if (i > 0 && l.free && lines[i - 1].free) assert.ok(l.y > lines[i - 1].y, type);
  }
});

test('an event always looks the same, and its neighbors hardly ever like it', () => {
  for (const type of types) {
    const looks = ids.map((id) => lookFor(id, type));
    assert.deepEqual(looks, ids.map((id) => lookFor(id, type)));
    assert.ok(looks.every((l) => l.template === FIRST[type]));
    const marks = looks.map((l) => `${l.palette} ${l.background}`);
    assert.ok(new Set(marks).size >= 8, type);
    assert.ok(marks.filter((m, i) => m === marks[i + 1]).length < ids.length * 0.18, type);
  }
});

test('the text of an event cannot become HTML', () => {
  const title = '<img src=x onerror=alert(1)> & "co"';
  const event = parseEventData('abcdefghijklmnopqrst', { title, description: '<b>hi</b>', startAt: Date.UTC(2027, 0, 5), country: 'US', price: 0, venueName: '</svg><script>' })!;
  for (const type of types) {
    for (const svg of [coverSvg({ id: 'x', type, title, short: '<i>' }), flyerSvg({ ...event, eventType: type }, 'en', Date.UTC(2027, 0, 1))]) {
      assert.deepEqual([...new Set([...svg.matchAll(/<\/?([^\s>/]+)/g)].map((m) => m[1]))].sort(), ['path', 'svg', 'text']);
      assert.doesNotMatch(svg, /NaN|undefined/);
    }
  }
});
