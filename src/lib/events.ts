// Event model shared by the build and by the browser page /e/.
// No DOM and no Node APIs here.
import { localPath, pageLang, t, type Lang } from '../i18n/index.ts';
import { nextOpening, spanOf, type Span } from './clock.ts';
import { countryName, countryOf, COUNTRIES, isActive, isCountry, localeOf } from './countries.ts';
import { isEventType, typeFromCategory, type EventType } from './event-types.ts';
import { citySlugOf, DEFAULT_TIMEZONE, slugBase, splitAddress, stateCode, STATES } from './places.ts';

export const FIRESTORE_EVENTS =
  'https://firestore.googleapis.com/v1/projects/eventfinder-1e921/databases/(default)/documents/events';

const HOUR = 3_600_000;
/** An event without endAt is treated as finished this long after it starts. */
const DEFAULT_DURATION = 6 * HOUR;
/** Old documents only hold a calendar day (UTC midnight). The day is over everywhere after 36 h. */
const LEGACY_DAY_OVER = 36 * HOUR;

export type EventStatus = 'published' | 'hidden' | 'cancelled';

export interface SiteEvent {
  id: string;
  title: string;
  description: string;
  eventType: EventType;
  /** Real instant, ms UTC. Null in old documents. */
  startAt: number | null;
  /** With several days, the end of the last one. */
  endAt: number | null;
  /** Null when it lasts one day. */
  span: Span | null;
  timezone: string;
  /** Calendar day at UTC midnight. The only date of old documents. */
  legacyDate: number | null;
  legacyTime: string;
  venueName: string;
  address: string;
  city: string;
  /** "el-centro-ca" or "mx/mexicali-bc". Null when the document has no city or no region. */
  citySlug: string | null;
  /** The code or the name of the region: src/lib/regions.ts. */
  state: string;
  /** Two letters. */
  country: string;
  postalCode: string;
  /** Old documents: free text. */
  legacyLocation: string;
  coords: { lat: number; lng: number } | null;
  /** The coordinates are the center of the city, not the address. */
  approximate: boolean;
  price: number | null;
  /** The price as the organizer wrote it. Empty: "price" says it all, in US dollars. */
  priceText: string;
  imageUrl: string | null;
  externalUrl: string | null;
  status: EventStatus;
  /** Added by an admin. */
  curated: boolean;
  /** Checked by an admin. */
  reviewed: boolean;
  /** A paid place first in the lists, until then: src/lib/featured.ts. */
  featuredUntil: number | null;
  /** The same for the dates of one event: src/lib/repeats.ts. Null when it cannot be told. */
  series: string | null;
}

export interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

type FirestoreValue = Record<string, unknown>;

export const isValidId = (id: string): boolean => /^[A-Za-z0-9_-]{1,128}$/.test(id);

/** REST value to the plain value the web SDK would return. */
function decode(v: FirestoreValue): unknown {
  if ('integerValue' in v) return Number(v.integerValue);
  if ('timestampValue' in v) return Date.parse(String(v.timestampValue));
  return v.stringValue ?? v.doubleValue ?? v.booleanValue ?? v.geoPointValue ?? null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Ms since epoch, or an SDK Timestamp. Rejects values Date cannot represent. */
function instant(v: unknown): number | null {
  const n = num((v as { toMillis?: () => number } | null)?.toMillis?.() ?? v);
  return n !== null && n > 0 && n < 8.64e15 ? n : null;
}

/** Only absolute http(s) URLs: blocks javascript:, data:, content: and the like. */
export function safeUrl(value: string, httpsOnly = false): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:')) return url.href;
  } catch {
    // Not an absolute URL.
  }
  return null;
}

function validTimezone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function coordinates(fields: Record<string, unknown>): SiteEvent['coords'] {
  const geo = fields.geoPoint as { latitude?: number; longitude?: number } | null | undefined;
  const pairs = [
    geo ? [num(geo.latitude ?? 0), num(geo.longitude ?? 0)] : null,
    [num(fields.latitude), num(fields.longitude)],
  ];
  for (const pair of pairs) {
    if (!pair) continue;
    const [lat, lng] = pair;
    if (lat == null || lng == null || (lat === 0 && lng === 0)) continue;
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** A missing status means published, as in the Firestore rules. Anything unknown stays hidden. */
function parseStatus(value: unknown): EventStatus {
  if (value === undefined || value === 'published') return 'published';
  return value === 'cancelled' ? 'cancelled' : 'hidden';
}

function defaultZone(country: string, state: string | null): string {
  if (country !== 'US') return isCountry(country) ? COUNTRIES[country].zones[0] : 'UTC';
  return state ? STATES[state].zones[0] : DEFAULT_TIMEZONE;
}

/**
 * One event on several dates: the same title, place and origin. The origin is who posted it, or,
 * for what an admin took from another website, that website.
 */
function seriesOf(title: string, place: string[], f: Record<string, unknown>): string | null {
  const url = safeUrl(str(f.externalUrl));
  const origin = f.source !== 'curated' ? str(f.organizerId) : url ? new URL(url).hostname : 'curated';
  if (!origin || !place.some(Boolean)) return null;
  const text = JSON.stringify([title, ...place, f.source === 'curated', origin].map((x) =>
    typeof x === 'string' ? x.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim() : x));
  // Two marks: one alone could be the same for two events.
  return hash(text) + hash(`${text}.`);
}

/** Null when the document has no usable id or title. Check isVisible before showing it. */
export function parseEventData(id: string, f: Record<string, unknown>): SiteEvent | null {
  const title = str(f.title);
  if (!isValidId(id) || !title) return null;

  const city = str(f.city);
  const country = countryOf(f.country);
  const state = country === 'US' ? stateCode(str(f.state)) : str(f.state);
  // Built from the city and the state, so that the URL always says what the page says.
  const citySlug = str(f.citySlug) && state ? citySlugOf(city, state, country) : '';
  const address = str(f.address);
  const venueName = str(f.venueName);
  const tz = str(f.timezone);
  const startAt = instant(f.startAt);
  const end = instant(f.endAt);
  const endAt = startAt !== null && end !== null && end > startAt ? end : null;
  const timezone = validTimezone(tz) ? tz : defaultZone(country, state);
  const eventType = str(f.eventType);
  const price = num(f.price);

  return {
    id,
    title,
    description: str(f.description),
    eventType: isEventType(eventType) ? eventType : typeFromCategory(str(f.category).toUpperCase()),
    startAt,
    endAt,
    span: startAt !== null && endAt !== null ? spanOf(startAt, endAt, timezone) : null,
    timezone,
    legacyDate: instant(f.date),
    legacyTime: str(f.time),
    venueName,
    address,
    city,
    citySlug: citySlug || null,
    state: state ?? str(f.state),
    country,
    // Older events have it at the end of the address.
    postalCode: str(f.postalCode) || splitAddress(address, city, state ?? '', country).postalCode,
    legacyLocation: str(f.location),
    coords: coordinates(f),
    approximate: f.geoApproximate === true,
    price: price !== null && price >= 0 ? price : null,
    priceText: str(f.priceText),
    imageUrl: safeUrl(str(f.imageUrl), true),
    externalUrl: safeUrl(str(f.externalUrl)),
    status: parseStatus(f.status),
    curated: f.source === 'curated',
    reviewed: f.reviewed === true,
    featuredUntil: instant(f.featuredUntil),
    series: seriesOf(title, venueName || address ? [venueName, address, citySlug || city] : [str(f.location)], f),
  };
}

export const parseEvent = (doc: FirestoreDocument): SiteEvent | null =>
  parseEventData(
    doc.name.split('/').pop() ?? '',
    Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, v]) => [k, decode(v)])),
  );

export function slugify(text: string): string {
  return slugBase(text).slice(0, 60).replace(/-+$/, '') || 'event';
}

export const eventSlug = (e: SiteEvent): string => `${slugify(e.title)}-${e.id}`;
export const eventPath = (e: SiteEvent): string => `/event/${eventSlug(e)}/`;

/** The moment the event starts, as well as we know it. */
export const startsAt = (e: SiteEvent): number | null => e.startAt ?? e.legacyDate;

export function endsAt(e: SiteEvent): number | null {
  if (e.startAt !== null) return e.endAt ?? e.startAt + DEFAULT_DURATION;
  return e.legacyDate === null ? null : e.legacyDate + LEGACY_DAY_OVER;
}

/** Without any date we cannot promise that it is still to come. */
export const isPast = (e: SiteEvent, now: number): boolean => (endsAt(e) ?? 0) < now;

export const isVisible = (e: SiteEvent): boolean => e.status !== 'hidden';

/** The events of a country that was closed stay out of the lists. */
export const isUpcoming = (e: SiteEvent, now: number): boolean =>
  e.status === 'published' && isActive(e.country) && !isPast(e, now);

/** Only events that an admin added or checked reach search engines. */
export const isIndexable = (e: SiteEvent, now: number): boolean =>
  e.startAt !== null && e.citySlug !== null && isUpcoming(e, now) && (e.curated || e.reviewed);

/** Where it goes in a list: its start or, once an event of several days has begun, the next time it opens. */
export function comesAt(e: SiteEvent, now: number): number {
  if (!e.span || now < e.startAt!) return startsAt(e) ?? Infinity;
  return (e.span.daily ? nextOpening(e.startAt!, e.endAt!, e.timezone, now) : null) ?? now;
}

export const byDate = (now: number) => (a: SiteEvent, b: SiteEvent): number => {
  const [x, y] = [comesAt(a, now), comesAt(b, now)];
  return x === y ? 0 : x - y;
};

/** "Sat, Jan 16, 2027" or "sáb, 16 ene 2027". */
function dayText(e: SiteEvent, ms: number, lang: string, options: Intl.DateTimeFormatOptions): string {
  const format = new Intl.DateTimeFormat(localeOf(e.country, lang), {
    month: 'short', day: 'numeric', timeZone: e.startAt !== null ? e.timezone : 'UTC', ...options,
  });
  if (lang !== 'es') return format.format(ms);
  // Each country writes the short date its own way, and browsers do not agree on it.
  const p = Object.fromEntries(format.formatToParts(ms).map((x) => [x.type, x.value.replace('.', '')]));
  return [p.weekday && `${p.weekday},`, p.day, p.month, p.year].filter(Boolean).join(' ');
}

/** "Dec 11 – Jan 6" for several days. */
function daysText(e: SiteEvent, ms: number, lang: string, options: Intl.DateTimeFormatOptions): string {
  const first = dayText(e, ms, lang, options);
  return e.span ? `${first} – ${dayText(e, e.span.last, lang, { ...options, timeZone: 'UTC' })}` : first;
}

export function formatDate(e: SiteEvent, lang = pageLang()): string {
  const ms = startsAt(e);
  return ms === null ? t('site.noDate', {}, lang) : daysText(e, ms, lang, { weekday: 'short', year: 'numeric' });
}

/** "Sat, Jan 16 · 7 AM": enough for a card. The year is there only when it is not obvious. */
export function formatShort(e: SiteEvent, now: number, lang = pageLang()): string {
  const ms = startsAt(e);
  if (ms === null) return formatDate(e, lang);
  const date = daysText(e, ms, lang, {
    ...(!e.span && { weekday: 'short' }), ...(Math.abs(ms - now) > 300 * 24 * HOUR && { year: 'numeric' }),
  });
  // "7 PM", but never "19" where the day has 24 hours.
  const clock = (at: number) => clockText(e, at, lang).replace(/:00(?=\s?[ap]\.?\s?m)/i, '');
  const time = e.startAt === null ? formatTime(e, lang) : clock(ms) + (e.span?.daily ? ` – ${clock(e.endAt!)}` : '');
  return [date, time].filter(Boolean).join(' · ');
}

const clockText = (e: SiteEvent, ms: number, lang: string): string =>
  new Intl.DateTimeFormat(localeOf(e.country, lang), { hour: 'numeric', minute: '2-digit', timeZone: e.timezone }).format(ms);

/** "PST". Some countries only have "GMT-8" for it; then, as the US says it. */
function zoneText(e: SiteEvent, ms: number, lang: string): string {
  const [own, us] = [localeOf(e.country, lang), `${lang}-US`].map(
    (locale) =>
      new Intl.DateTimeFormat(locale, { timeZone: e.timezone, timeZoneName: 'short' })
        .formatToParts(ms).find((p) => p.type === 'timeZoneName')?.value ?? '',
  );
  return own.startsWith('GMT') ? us : own;
}

export function formatTime(e: SiteEvent, lang = pageLang()): string {
  if (e.startAt === null) return /^\d{1,2}:\d{2}$/.test(e.legacyTime) ? e.legacyTime : '';
  const start = clockText(e, e.startAt, lang);
  if (e.endAt === null) return `${start} ${zoneText(e, e.startAt, lang)}`;
  const end = clockText(e, e.endAt, lang);
  if (e.span?.daily) return t('site.daily', { time: `${start} – ${end} ${zoneText(e, e.endAt, lang)}` }, lang as Lang);
  const [first, last] = [e.startAt, e.endAt].map((ms) => dayText(e, ms, lang, {}));
  return `${start} – ${first === last ? '' : `${last}, `}${end} ${zoneText(e, e.endAt, lang)}`;
}

export function formatPrice(e: SiteEvent, lang = pageLang()): string {
  if (e.priceText) return e.priceText;
  if (e.price === null) return '';
  if (e.price === 0) return t('site.free', {}, lang);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(e.price);
}

/** "El Centro, CA", and outside the US "Mexicali, BC, Mexico". */
export const formatCity = (
  e: Pick<SiteEvent, 'city' | 'state' | 'country'>, lang = pageLang(), withCountry = e.country !== 'US',
): string => [e.city, e.state, withCountry && e.city ? countryName(e.country, lang) : ''].filter(Boolean).join(', ');

export const streetOf = (e: SiteEvent): string => splitAddress(e.address, e.city, e.state, e.country).street;

export function formatPlace(e: SiteEvent, lang = pageLang()): string {
  const region = [formatCity(e, lang, false), e.postalCode].filter(Boolean).join(' ');
  const country = e.country !== 'US' ? countryName(e.country, lang) : '';
  return (
    [e.venueName, streetOf(e), [region, region && country].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || e.legacyLocation
  );
}

/** The venue and the city, without the address. */
export const formatWhere = (e: SiteEvent, lang = pageLang()): string =>
  [e.venueName, formatCity(e, lang)].filter(Boolean).join(' · ') || formatPlace(e, lang);

/** What to ask a map app for: the address, which people recognize, or the coordinates. */
export function mapTarget(e: SiteEvent): string | null {
  const country = e.country !== 'US' ? countryName(e.country, 'en') : '';
  const text = [e.venueName, streetOf(e), e.city, `${e.state} ${e.postalCode}`.trim(), country].filter(Boolean).join(', ');
  if (e.venueName || e.address) return text;
  return e.coords ? `${e.coords.lat},${e.coords.lng}` : text || e.legacyLocation || null;
}

/** 2026-12-18T19:00:00-08:00: the local time with its offset, as Google asks for. */
export function isoWithOffset(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'longOffset',
  }).formatToParts(ms);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const offset = p.timeZoneName === 'GMT' ? '+00:00' : p.timeZoneName.replace('GMT', '');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offset}`;
}

/** schema.org Event, or null when a start, a place or a city is missing. */
export function eventJsonLd(e: SiteEvent, pageUrl: string): Record<string, unknown> | null {
  if (e.startAt === null || !(e.venueName || e.address) || !e.city) return null;
  const street = streetOf(e);
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    startDate: isoWithOffset(e.startAt, e.timezone),
    ...(e.endAt !== null && { endDate: isoWithOffset(e.endAt, e.timezone) }),
    eventStatus: `https://schema.org/${e.status === 'cancelled' ? 'EventCancelled' : 'EventScheduled'}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: pageUrl,
    ...(e.description && { description: e.description }),
    ...(e.imageUrl && { image: [e.imageUrl] }),
    location: {
      '@type': 'Place',
      name: e.venueName || e.address,
      address: {
        '@type': 'PostalAddress',
        ...(street && { streetAddress: street }),
        addressLocality: e.city,
        ...(e.state && { addressRegion: e.state }),
        ...(e.postalCode && { postalCode: e.postalCode }),
        addressCountry: e.country,
      },
      ...(e.coords && !e.approximate && {
        geo: { '@type': 'GeoCoordinates', latitude: e.coords.lat, longitude: e.coords.lng },
      }),
    },
    ...(e.price === 0 && !e.priceText && e.country !== 'US' && { isAccessibleForFree: true }),
    // Only these are known to be in dollars.
    ...(e.price !== null && !e.priceText && e.country === 'US' && {
      offers: { '@type': 'Offer', price: e.price, priceCurrency: 'USD', url: e.externalUrl ?? pageUrl },
    }),
  };
}

/** A number that changes with the content. */
export function mark(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
const hash = (text: string): string => mark(text).toString(36);

/**
 * To tell what changed since the build. They compare the data and not the texts: the dates
 * of Node and those of each browser are not always written the same.
 */
export const revisionOf = (e: SiteEvent): string => hash(JSON.stringify(e));
/** Only what a card shows. */
export const lookOf = (e: SiteEvent): string =>
  hash(JSON.stringify([
    e.title, e.startAt, e.timezone, e.legacyDate, e.startAt === null && e.legacyTime, formatWhere(e, 'en'), e.price, e.priceText,
    e.eventType, e.imageUrl, e.featuredUntil, e.span && e.endAt,
  ]));

/** The page that loads an event live: the fixed one is missing or out of date. */
export const livePath = (id: string, lang = pageLang()): string => localPath(`/e/?id=${id}`, lang);

/** JSON that is safe inside a <script> element, whatever the user typed. */
export const jsonForScript = (data: unknown): string =>
  JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

/** Calendar day in a time zone, as a day count, so days can be subtracted. */
function dayNumber(ms: number, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(ms)
      .map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day) / (24 * HOUR);
}

/** Friday to Sunday of this week, counted in the time zone of the city. Of several days, one is enough. */
export function isThisWeekend(e: SiteEvent, now: number, cityTimezone: string): boolean {
  const start = startsAt(e);
  if (start === null) return false;
  const today = dayNumber(now, cityTimezone);
  const weekday = (today + 4) % 7; // Day 0 (1 Jan 1970) was a Thursday; 0 = Sunday.
  const friday = weekday === 0 ? today - 2 : today + (5 - weekday);
  const first = dayNumber(start, e.startAt !== null ? e.timezone : 'UTC');
  const last = e.span ? e.span.last / (24 * HOUR) : first;
  return first <= friday + 2 && last >= (e.span ? Math.max(friday, today) : friday);
}
