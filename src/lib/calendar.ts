// An event as a file for a calendar (.ics, RFC 5545). No DOM here: the pages of events link to it.
import { DAY, dayText, dayUtc, toLocal, zonedToUtc } from './clock.ts';
import { formatPlace, type SiteEvent } from './events.ts';
import type { Lang } from '../i18n/index.ts';

/** A calendar needs an end. Without one, the event takes this long there. */
export const NO_END_MS = 3_600_000;

/** Whether a calendar can hold it: it has a day, and it is on. */
export const hasCalendar = (e: SiteEvent, now: number): boolean =>
  e.status === 'published' && (e.startAt ?? e.legacyDate) !== null && endOf(e) > now;

const endOf = (e: SiteEvent): number => (e.startAt !== null ? (e.endAt ?? e.startAt + NO_END_MS) : e.legacyDate! + DAY);

// ---------- the pieces of the format

/** Commas, semicolons and line breaks have a meaning in the file. */
const text = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[;,]/g, '\\$&').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');

/** No line longer than 75 bytes: the rest goes on in the next one, after a space. A letter is never cut. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let bytes = 0;
  for (const letter of line) {
    const size = new TextEncoder().encode(letter).length;
    if (bytes + size > (out.length === 0 ? 75 : 74)) {
      out.push(part);
      part = '';
      bytes = 0;
    }
    part += letter;
    bytes += size;
  }
  return [...out, part].join('\r\n ');
}

const stamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const local = (ms: number, zone: string): string => {
  const { date, time } = toLocal(ms, zone);
  return `${date.replaceAll('-', '')}T${time.replace(':', '')}00`;
};

// ---------- the time zone
// Calendars know "America/Tijuana" by its name, but the format asks the file to explain it. It says
// what the clocks do from a year before the event until a year after it.

/** Minutes ahead of UTC. */
function offsetAt(ms: number, zone: string): number {
  const { date, time } = toLocal(ms, zone);
  return Math.round((Date.parse(`${date}T${time}:00Z`) - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

const offsetText = (minutes: number): string => {
  const [h, m] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  return `${minutes < 0 ? '-' : '+'}${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`;
};

/** The moments when the clocks change, to the minute. */
export function clockChanges(zone: string, from: number, to: number): { at: number; before: number; after: number }[] {
  const found = [];
  let last = offsetAt(from, zone);
  for (let day = from; day < to; day += DAY) {
    const next = offsetAt(day + DAY, zone);
    if (next === last) continue;
    let [low, high] = [day, day + DAY];
    while (high - low > 60_000) {
      const middle = low + Math.floor((high - low) / 120_000) * 60_000;
      if (offsetAt(middle, zone) === last) low = middle;
      else high = middle;
    }
    found.push({ at: high, before: last, after: next });
    last = next;
  }
  return found;
}

const zones = new Map<string, string[]>();

function zoneLines(zone: string, start: number, end: number): string[] {
  const [first, last] = [new Date(start).getUTCFullYear() - 1, new Date(end).getUTCFullYear() + 1];
  const key = `${zone} ${first} ${last}`;
  const known = zones.get(key);
  if (known) return known;
  const from = Date.UTC(first, 0, 1);
  const part = (name: string, when: string, before: number, after: number) => [
    `BEGIN:${name}`, `DTSTART:${when}`, `TZOFFSETFROM:${offsetText(before)}`, `TZOFFSETTO:${offsetText(after)}`, `END:${name}`,
  ];
  const base = offsetAt(from, zone);
  const lines = [
    'BEGIN:VTIMEZONE',
    `TZID:${zone}`,
    ...part('STANDARD', '19700101T000000', base, base),
    // The time on the clocks just before they change.
    ...clockChanges(zone, from, Date.UTC(last + 1, 0, 1)).flatMap((c) =>
      part(c.after > c.before ? 'DAYLIGHT' : 'STANDARD', stamp(c.at + c.before * 60_000).slice(0, 15), c.before, c.after),
    ),
    'END:VTIMEZONE',
  ];
  zones.set(key, lines);
  return lines;
}

// ---------- the event

/** When it is, as the page says it: every day at its hours, or from the start to the end. */
function whenLines(e: SiteEvent): string[] {
  if (e.startAt === null) {
    // An old event has only its day.
    const day = dayText(e.legacyDate!);
    return [`DTSTART;VALUE=DATE:${day.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${dayText(e.legacyDate!, 1).replaceAll('-', '')}`];
  }
  const zone = e.timezone;
  const at = (ms: number) => `;TZID=${zone}:${local(ms, zone)}`;
  const end = e.endAt ?? e.startAt + NO_END_MS;
  if (!e.span?.daily) return [`DTSTART${at(e.startAt)}`, `DTEND${at(end)}`];
  // Open every day from the hour of the start to the hour of the end, which may be after midnight.
  const [opens, closes] = [toLocal(e.startAt, zone), toLocal(end, zone)];
  const firstDay = dayUtc(opens.date)!;
  const closing = zonedToUtc(dayText(firstDay, closes.time > opens.time ? 0 : 1), closes.time, zone) ?? e.startAt + NO_END_MS;
  const days = Math.round((e.span.last - firstDay) / DAY) + 1;
  return [`DTSTART${at(e.startAt)}`, `DTEND${at(closing)}`, `RRULE:FREQ=DAILY;COUNT=${days}`];
}

/** The file, or null when a calendar cannot hold the event. "url" is its page, and "now" goes in the file. */
export function icsOf(e: SiteEvent, url: string, now: number, lang: Lang): string | null {
  if (!hasCalendar(e, now)) return null;
  const place = formatPlace(e, lang).replaceAll(' · ', ', ');
  const about = [e.description.trim(), url].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EventFinder//geteventfinder.com//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(e.startAt !== null ? zoneLines(e.timezone, e.startAt, endOf(e)) : []),
    'BEGIN:VEVENT',
    `UID:${e.id}@geteventfinder.com`,
    `DTSTAMP:${stamp(now)}`,
    ...whenLines(e),
    `SUMMARY:${text(e.title)}`,
    ...(place ? [`LOCATION:${text(place)}`] : []),
    ...(e.coords && !e.approximate ? [`GEO:${e.coords.lat.toFixed(6)};${e.coords.lng.toFixed(6)}`] : []),
    `DESCRIPTION:${text(about)}`,
    `URL:${url}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** "community-yard-sale.ics" */
export const icsName = (e: SiteEvent): string =>
  `${e.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'event'}.ics`;
