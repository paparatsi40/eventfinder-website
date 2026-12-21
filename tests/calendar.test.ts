import assert from 'node:assert/strict';
import { test } from 'node:test';
import ICAL from 'ical.js';
import '../src/i18n/all.ts';
import { clockChanges, hasCalendar, icsName, icsOf, NO_END_MS } from '../src/lib/calendar.ts';
import { toLocal } from '../src/lib/clock.ts';
import { parseEventData, type SiteEvent } from '../src/lib/events.ts';

const NOW = Date.parse('2026-12-17T20:00:00Z');
const URL = 'https://geteventfinder.com/event/feria-abc123/';
const PLACES = {
  elCentro: { timezone: 'America/Los_Angeles', country: 'US', city: 'El Centro', state: 'CA', citySlug: 'el-centro-ca' },
  mexicali: { timezone: 'America/Tijuana', country: 'MX', city: 'Mexicali', state: 'BC', citySlug: 'mexicali-bc' },
  mexicoCity: { timezone: 'America/Mexico_City', country: 'MX', city: 'Ciudad de México', state: 'CDMX', citySlug: 'ciudad-de-mexico-cdmx' },
};
const event = (place: keyof typeof PLACES, start: string, end: string | null, more = {}): SiteEvent =>
  parseEventData('abc123', {
    title: 'Feria', description: '', startAt: Date.parse(start), endAt: end ? Date.parse(end) : null, venueName: 'Bucklin Park',
    address: '800 S 8th St', price: 0, status: 'published', ...PLACES[place], ...more,
  })!;

/** What a calendar understands: here, the one of Thunderbird. It uses the time zone that the file explains. */
function read(ics: string) {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  const vevent = calendar.getFirstSubcomponent('vevent')!;
  const zone = calendar.getFirstSubcomponent('vtimezone');
  const timezone = zone && new ICAL.Timezone({ component: zone, tzid: String(zone.getFirstPropertyValue('tzid')) });
  const instant = (time: ICAL.Time) => {
    if (timezone) time.zone = timezone;
    return time.toJSDate().getTime();
  };
  const found = new ICAL.Event(vevent);
  const starts: number[] = [];
  if (found.isRecurring()) for (let it = found.iterator(), next = it.next(); next && starts.length < 100; next = it.next()) starts.push(instant(next));
  return {
    start: instant(vevent.getFirstPropertyValue('dtstart') as ICAL.Time),
    end: instant(vevent.getFirstPropertyValue('dtend') as ICAL.Time),
    starts,
    text: (name: string) => vevent.getFirstPropertyValue(name) as string | null,
    zone: timezone?.tzid,
    lines: ics.split('\r\n'),
  };
}
const ics = (e: SiteEvent, lang: 'en' | 'es' = 'en') => icsOf(e, URL, NOW, lang)!;
const at = (ms: number, zone: string) => Object.values(toLocal(ms, zone)).join(' ');

test('calendar: the hour of El Centro, Mexicali and Mexico City, in winter and in summer', () => {
  const cases: [keyof typeof PLACES, string, string, string][] = [
    // Pacific time: UTC-8 in winter and UTC-7 in summer, on both sides of the border.
    ['elCentro', '2027-01-16T07:00-08:00', '2027-01-16T13:00-08:00', 'DTSTART;TZID=America/Los_Angeles:20270116T070000'],
    ['elCentro', '2027-07-04T19:00-07:00', '2027-07-04T22:00-07:00', 'DTSTART;TZID=America/Los_Angeles:20270704T190000'],
    ['mexicali', '2027-01-16T07:00-08:00', '2027-01-16T13:00-08:00', 'DTSTART;TZID=America/Tijuana:20270116T070000'],
    ['mexicali', '2027-07-04T19:00-07:00', '2027-07-04T22:00-07:00', 'DTSTART;TZID=America/Tijuana:20270704T190000'],
    // The day when the clocks change, and the days around it.
    ['elCentro', '2027-03-13T22:00-08:00', '2027-03-14T03:30-07:00', 'DTSTART;TZID=America/Los_Angeles:20270313T220000'],
    ['mexicali', '2027-03-14T10:00-07:00', '2027-03-14T12:00-07:00', 'DTSTART;TZID=America/Tijuana:20270314T100000'],
    ['elCentro', '2027-11-07T01:30-08:00', '2027-11-07T04:00-08:00', 'DTSTART;TZID=America/Los_Angeles:20271107T013000'],
    // Mexico City stopped changing its clocks in 2022: UTC-6 all year.
    ['mexicoCity', '2027-01-16T18:00-06:00', '2027-01-16T23:30-06:00', 'DTSTART;TZID=America/Mexico_City:20270116T180000'],
    ['mexicoCity', '2027-07-10T18:00-06:00', '2027-07-11T01:00-06:00', 'DTSTART;TZID=America/Mexico_City:20270710T180000'],
  ];
  for (const [place, start, end, line] of cases) {
    const e = event(place, start, end);
    const got = read(ics(e));
    assert.ok(got.lines.includes(line), `${place} ${start}: ${got.lines.find((l) => l.startsWith('DTSTART;'))}`);
    // The second hour of 1:30 on the day when the clocks go back cannot be told apart in the file.
    if (!start.startsWith('2027-11-07')) assert.equal(got.start, e.startAt, `${place} ${start}`);
    assert.equal(got.end, e.endAt, `${place} ${end}`);
    assert.equal(got.zone, PLACES[place].timezone);
  }
  // The same hour on the clock is another instant in each city.
  const three = (['elCentro', 'mexicali', 'mexicoCity'] as const).map((p) => {
    const zone = PLACES[p].timezone;
    const offset = { 'America/Mexico_City': '-06:00' }[zone] ?? '-07:00';
    return read(ics(event(p, `2027-07-10T18:00${offset}`, null))).start;
  });
  assert.deepEqual(three.map((ms) => new Date(ms).toISOString()), ['2027-07-11T01:00:00.000Z', '2027-07-11T01:00:00.000Z', '2027-07-11T00:00:00.000Z']);
});

test('calendar: the file explains what the clocks do', () => {
  const changes = (zone: string) =>
    clockChanges(zone, Date.UTC(2026, 0, 1), Date.UTC(2028, 0, 1)).map((c) => `${new Date(c.at).toISOString().slice(0, 16)} ${c.before} ${c.after}`);
  const pacific = ['2026-03-08T10:00 -480 -420', '2026-11-01T09:00 -420 -480', '2027-03-14T10:00 -480 -420', '2027-11-07T09:00 -420 -480'];
  assert.deepEqual(changes('America/Los_Angeles'), pacific);
  assert.deepEqual(changes('America/Tijuana'), pacific);
  assert.deepEqual(changes('America/Mexico_City'), []);
  assert.deepEqual(changes('America/Phoenix'), []);

  const lines = read(ics(event('mexicoCity', '2027-07-10T18:00-06:00', null))).lines;
  assert.ok(!lines.includes('BEGIN:DAYLIGHT'));
  assert.deepEqual(lines.slice(lines.indexOf('BEGIN:VTIMEZONE'), lines.indexOf('END:VTIMEZONE') + 1), [
    'BEGIN:VTIMEZONE', 'TZID:America/Mexico_City', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0600', 'TZOFFSETTO:-0600',
    'END:STANDARD', 'END:VTIMEZONE',
  ]);
  const tijuana = read(ics(event('mexicali', '2027-03-14T10:00-07:00', null))).lines.join('\n');
  assert.match(tijuana, /BEGIN:DAYLIGHT\nDTSTART:20270314T020000\nTZOFFSETFROM:-0800\nTZOFFSETTO:-0700\nEND:DAYLIGHT/);
  assert.match(tijuana, /BEGIN:STANDARD\nDTSTART:20271107T020000\nTZOFFSETFROM:-0700\nTZOFFSETTO:-0800\nEND:STANDARD/);
});

test('calendar: several days are in it as the page says them', () => {
  // Open every day from 17:00 to 23:00, from December 11 to January 6.
  const fair = event('elCentro', '2026-12-18T17:00-08:00', '2027-01-06T23:00-08:00');
  assert.ok(fair.span?.daily);
  let got = read(ics(fair));
  assert.ok(got.lines.includes('DTEND;TZID=America/Los_Angeles:20261218T230000') && got.lines.includes('RRULE:FREQ=DAILY;COUNT=20'));
  assert.equal(got.starts.length, 20);
  assert.deepEqual([got.starts[0], got.starts.at(-1)!].map((ms) => at(ms, fair.timezone)), ['2026-12-18 17:00', '2027-01-06 17:00']);

  // Every day at the same hour of the clock, also when the clocks change in between.
  const spring = event('mexicali', '2027-03-12T18:00-08:00', '2027-03-16T22:00-07:00');
  got = read(ics(spring));
  assert.deepEqual(got.starts.map((ms) => at(ms, spring.timezone)), ['12', '13', '14', '15', '16'].map((d) => `2027-03-${d} 18:00`));
  assert.equal(got.starts[2] - got.starts[1], 23 * 3_600_000);
  assert.equal(at(got.end, spring.timezone), '2027-03-12 22:00');

  // Three nights, from 20:00 to 02:00: the last one ends on the day after.
  const nights = event('mexicoCity', '2026-12-18T20:00-06:00', '2026-12-21T02:00-06:00');
  got = read(ics(nights));
  assert.ok(got.lines.includes('RRULE:FREQ=DAILY;COUNT=3') && got.lines.includes('DTEND;TZID=America/Mexico_City:20261219T020000'));
  assert.equal(at(got.starts[2], nights.timezone), '2026-12-20 20:00');

  // It never closes: one piece from the start to the end.
  const whole = event('elCentro', '2026-12-18T18:00-08:00', '2026-12-20T14:00-08:00');
  assert.equal(whole.span?.daily, false);
  got = read(ics(whole));
  assert.deepEqual([got.start, got.end, got.starts.length], [whole.startAt, whole.endAt, 0]);
  assert.ok(!got.lines.some((l) => l.startsWith('RRULE')));
});

test('calendar: the title, the place with its address and the link', () => {
  const e = event('mexicali', '2027-01-16T07:00-08:00', null, {
    title: 'Feria, música; y “más” \\ 100% ñandú 🎉', description: 'Trae silla.\r\nNiños gratis, hasta las 10; después no.\n\nGracias',
    address: 'Av. Reforma 1000, Centro', postalCode: '21100', latitude: 32.6245, longitude: -115.4523,
  });
  const got = read(ics(e, 'es'));
  assert.equal(got.text('summary'), e.title);
  assert.equal(got.text('location'), 'Bucklin Park, Av. Reforma 1000, Centro, Mexicali, BC 21100, México');
  assert.equal(got.text('description'), `Trae silla.\nNiños gratis, hasta las 10; después no.\n\nGracias\n\n${URL}`);
  assert.equal(got.text('url'), URL);
  assert.equal(got.text('uid'), 'abc123@geteventfinder.com');
  assert.equal(got.end - got.start, NO_END_MS); // Without an end, an hour.
  assert.equal(read(ics(e, 'en')).text('location'), 'Bucklin Park, Av. Reforma 1000, Centro, Mexicali, BC 21100, Mexico');
  assert.ok(got.lines.includes('GEO:32.624500;-115.452300'));
  // The center of the city is not where the event is.
  assert.ok(!read(ics({ ...e, approximate: true })).lines.some((l) => l.startsWith('GEO')));
  assert.equal(read(ics({ ...e, description: '' })).text('description'), URL);

  // The shape that calendars ask for.
  const file = ics({ ...e, description: 'ñ'.repeat(300) + ' 🎉'.repeat(40) });
  assert.ok(file.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(file) && !/\r(?!\n)/.test(file));
  for (const line of file.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal(read(file).text('description'), 'ñ'.repeat(300) + ' 🎉'.repeat(40) + `\n\n${URL}`);
  assert.deepEqual(file.split('\r\n').slice(0, 5), ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EventFinder//geteventfinder.com//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']);
  assert.ok(file.includes('\r\nDTSTAMP:20261217T200000Z\r\n'));
  assert.equal(icsName(e), 'feria-musica-y-mas-100-nandu.ics');
  assert.equal(icsName({ ...e, title: '🎉' }), 'event.ics');
});

test('calendar: only events that are on', () => {
  const e = event('elCentro', '2027-01-16T07:00-08:00', '2027-01-16T13:00-08:00');
  assert.ok(hasCalendar(e, NOW));
  for (const status of ['cancelled', 'hidden'] as const) {
    assert.ok(!hasCalendar({ ...e, status }, NOW));
    assert.equal(icsOf({ ...e, status }, URL, NOW, 'en'), null);
  }
  assert.ok(hasCalendar(e, e.endAt! - 1) && !hasCalendar(e, e.endAt! + 1));
  // An old event of the app has a day and no hour: the whole day.
  const old = parseEventData('old1', { title: 'Old', date: Date.parse('2027-02-03T00:00:00Z'), location: 'Somewhere', status: 'published' })!;
  const lines = icsOf(old, URL, NOW, 'en')!.split('\r\n');
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270203') && lines.includes('DTEND;VALUE=DATE:20270204') && !lines.includes('BEGIN:VTIMEZONE'));
  assert.ok(lines.includes('LOCATION:Somewhere'));
});
