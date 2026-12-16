// Event model shared by the build and by the browser page /e/.
// No DOM and no Node APIs here.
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
  endAt: number | null;
  timezone: string;
  /** Calendar day at UTC midnight. The only date of old documents. */
  legacyDate: number | null;
  legacyTime: string;
  venueName: string;
  address: string;
  city: string;
  /** "el-centro-ca". Null when the document has no city or no US state. */
  citySlug: string | null;
  state: string;
  country: string;
  /** Old documents: free text. */
  legacyLocation: string;
  coords: { lat: number; lng: number } | null;
  /** The coordinates are the center of the city, not the address. */
  approximate: boolean;
  price: number | null;
  imageUrl: string | null;
  externalUrl: string | null;
  status: EventStatus;
  /** Added by an admin. */
  curated: boolean;
  /** Checked by an admin. */
  reviewed: boolean;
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

/** Null when the document has no usable id or title. Check isVisible before showing it. */
export function parseEventData(id: string, f: Record<string, unknown>): SiteEvent | null {
  const title = str(f.title);
  if (!isValidId(id) || !title) return null;

  const city = str(f.city);
  const state = stateCode(str(f.state));
  // Built from the city and the state, so that the URL always says what the page says.
  const citySlug = str(f.citySlug) && state ? citySlugOf(city, state) : '';
  const tz = str(f.timezone);
  const startAt = instant(f.startAt);
  const endAt = instant(f.endAt);
  const eventType = str(f.eventType);
  const price = num(f.price);

  return {
    id,
    title,
    description: str(f.description),
    eventType: isEventType(eventType) ? eventType : typeFromCategory(str(f.category).toUpperCase()),
    startAt,
    endAt: startAt !== null && endAt !== null && endAt > startAt ? endAt : null,
    timezone: validTimezone(tz) ? tz : state ? STATES[state].zones[0] : DEFAULT_TIMEZONE,
    legacyDate: instant(f.date),
    legacyTime: str(f.time),
    venueName: str(f.venueName),
    address: str(f.address),
    city,
    citySlug: citySlug || null,
    state: state ?? str(f.state),
    country: str(f.country) || (state ? 'US' : ''),
    legacyLocation: str(f.location),
    coords: coordinates(f),
    approximate: f.geoApproximate === true,
    price: price !== null && price >= 0 ? price : null,
    imageUrl: safeUrl(str(f.imageUrl), true),
    externalUrl: safeUrl(str(f.externalUrl)),
    status: parseStatus(f.status),
    curated: f.source === 'curated',
    reviewed: f.reviewed === true,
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

/** Sort key and the moment the event starts, as well as we know it. */
export const startsAt = (e: SiteEvent): number | null => e.startAt ?? e.legacyDate;

export function endsAt(e: SiteEvent): number | null {
  if (e.startAt !== null) return e.endAt ?? e.startAt + DEFAULT_DURATION;
  return e.legacyDate === null ? null : e.legacyDate + LEGACY_DAY_OVER;
}

/** Without any date we cannot promise that it is still to come. */
export const isPast = (e: SiteEvent, now: number): boolean => (endsAt(e) ?? 0) < now;

export const isVisible = (e: SiteEvent): boolean => e.status !== 'hidden';

export const isUpcoming = (e: SiteEvent, now: number): boolean => e.status === 'published' && !isPast(e, now);

/** Only events that an admin added or checked reach search engines. */
export const isIndexable = (e: SiteEvent, now: number): boolean =>
  e.startAt !== null && e.citySlug !== null && isUpcoming(e, now) && (e.curated || e.reviewed);

export const byStart = (a: SiteEvent, b: SiteEvent): number =>
  (startsAt(a) ?? Infinity) - (startsAt(b) ?? Infinity);

export function formatDate(e: SiteEvent): string {
  const ms = startsAt(e);
  if (ms === null) return 'Date to be announced';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: e.startAt !== null ? e.timezone : 'UTC',
  }).format(ms);
}

/** "Sat, Jan 16 · 7 AM": enough for a card. The year is there only when it is not obvious. */
export function formatShort(e: SiteEvent, now: number): string {
  const ms = startsAt(e);
  if (ms === null) return formatDate(e);
  const timeZone = e.startAt !== null ? e.timezone : 'UTC';
  const date = new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone, ...(Math.abs(ms - now) > 300 * 24 * HOUR && { year: 'numeric' }),
  }).format(ms);
  const time = e.startAt === null
    ? formatTime(e)
    : new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(ms).replace(':00', '');
  return [date, time].filter(Boolean).join(' · ');
}

export function formatTime(e: SiteEvent): string {
  if (e.startAt === null) return /^\d{1,2}:\d{2}$/.test(e.legacyTime) ? e.legacyTime : '';
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', timeZone: e.timezone };
  const last = new Intl.DateTimeFormat('en-US', { ...opts, timeZoneName: 'short' });
  if (e.endAt === null) return last.format(e.startAt);
  const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'short', timeZone: e.timezone });
  const end =
    day.format(e.startAt) === day.format(e.endAt)
      ? last
      : new Intl.DateTimeFormat('en-US', { ...opts, month: 'short', day: 'numeric', timeZoneName: 'short' });
  return `${new Intl.DateTimeFormat('en-US', opts).format(e.startAt)} – ${end.format(e.endAt)}`;
}

export function formatPrice(e: SiteEvent): string {
  if (e.price === null) return '';
  if (e.price === 0) return 'Free';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(e.price);
}

export function formatPlace(e: SiteEvent): string {
  const { street, postalCode } = splitAddress(e.address, e.city, e.state);
  const region = [[e.city, e.state].filter(Boolean).join(', '), postalCode].filter(Boolean).join(' ');
  return [e.venueName, street, region].filter(Boolean).join(' · ') || e.legacyLocation;
}

/** The venue and the city, without the address. */
export const formatWhere = (e: SiteEvent): string =>
  [e.venueName, [e.city, e.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || formatPlace(e);

/** What to ask a map app for: the address, which people recognize, or the coordinates. */
export function mapTarget(e: SiteEvent): string | null {
  const { street, postalCode } = splitAddress(e.address, e.city, e.state);
  const text = [e.venueName, street, e.city, `${e.state} ${postalCode}`.trim()].filter(Boolean).join(', ');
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
  const { street, postalCode } = splitAddress(e.address, e.city, e.state);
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
        ...(postalCode && { postalCode }),
        ...(e.country && { addressCountry: e.country }),
      },
      ...(e.coords && !e.approximate && {
        geo: { '@type': 'GeoCoordinates', latitude: e.coords.lat, longitude: e.coords.lng },
      }),
    },
    ...(e.price !== null && {
      offers: { '@type': 'Offer', price: e.price, priceCurrency: 'USD', url: e.externalUrl ?? pageUrl },
    }),
  };
}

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

/** Friday to Sunday of this week, counted in the time zone of the city. */
export function isThisWeekend(e: SiteEvent, now: number, cityTimezone: string): boolean {
  const start = startsAt(e);
  if (start === null) return false;
  const today = dayNumber(now, cityTimezone);
  const weekday = (today + 4) % 7; // Day 0 (1 Jan 1970) was a Thursday; 0 = Sunday.
  const friday = weekday === 0 ? today - 2 : today + (5 - weekday);
  const day = dayNumber(start, e.startAt !== null ? e.timezone : 'UTC');
  return day >= friday && day <= friday + 2;
}
