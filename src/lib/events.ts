// Event model shared by the build and by the browser page /e/.
// No DOM and no Node APIs here.
import { DEFAULT_TIMEZONE, findCity } from './site.ts';

export const FIRESTORE_EVENTS =
  'https://firestore.googleapis.com/v1/projects/eventfinder-1e921/databases/(default)/documents/events';

const HOUR = 3_600_000;
/** An event without endAt is treated as finished this long after it starts. */
const DEFAULT_DURATION = 6 * HOUR;
/** Old documents only hold a calendar day (UTC midnight). The day is over everywhere after 36 h. */
const LEGACY_DAY_OVER = 36 * HOUR;

export const CATEGORIES: Record<string, string> = {
  MUSIC: 'Music',
  TECHNOLOGY: 'Technology',
  FOOD: 'Food & Drink',
  SPORTS: 'Sports',
  ART: 'Art & Culture',
  BUSINESS: 'Business',
  EDUCATION: 'Education',
  NETWORKING: 'Networking',
  OTHER: 'Other',
};

export interface SiteEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  /** Real instant, ms UTC. Null in old documents. */
  startAt: number | null;
  endAt: number | null;
  timezone: string;
  /** Old documents: calendar day at UTC midnight. */
  legacyDate: number | null;
  legacyTime: string;
  venueName: string;
  address: string;
  city: string;
  /** Only set when it is one of the cities of this site. */
  citySlug: string | null;
  state: string;
  country: string;
  /** Old documents: free text. */
  legacyLocation: string;
  coords: { lat: number; lng: number } | null;
  price: number | null;
  imageUrl: string | null;
  externalUrl: string | null;
  cancelled: boolean;
}

export interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

type FirestoreValue = Record<string, unknown>;

export const isValidId = (id: string): boolean => /^[A-Za-z0-9_-]{1,128}$/.test(id);

function str(v: FirestoreValue | undefined): string {
  return typeof v?.stringValue === 'string' ? v.stringValue.trim() : '';
}

function num(v: FirestoreValue | undefined): number | null {
  if (!v) return null;
  const raw = v.integerValue ?? v.doubleValue;
  if (raw === undefined || raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Accepts ms since epoch or a Firestore timestamp. Rejects values Date cannot represent. */
function instant(v: FirestoreValue | undefined): number | null {
  const n = typeof v?.timestampValue === 'string' ? Date.parse(v.timestampValue) : num(v);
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

function coordinates(fields: Record<string, FirestoreValue>): SiteEvent['coords'] {
  const geo = fields.geoPoint?.geoPointValue as { latitude?: number; longitude?: number } | undefined;
  const pairs = [
    geo ? [geo.latitude ?? 0, geo.longitude ?? 0] : null,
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

/**
 * Returns null for documents that must not be shown: no usable id or title, or
 * a status other than published/active/cancelled. A missing status means an old
 * document, which counts as published.
 */
export function parseEvent(doc: FirestoreDocument): SiteEvent | null {
  const id = doc.name.split('/').pop() ?? '';
  const f = doc.fields ?? {};
  const title = str(f.title);
  if (!isValidId(id) || !title) return null;

  const status = str(f.status).toLowerCase();
  const cancelled = status === 'cancelled' || status === 'canceled';
  if (status && !cancelled && status !== 'published' && status !== 'active') return null;

  const city = findCity(str(f.citySlug));
  const tz = str(f.timezone);
  const startAt = instant(f.startAt);
  const endAt = instant(f.endAt);
  const category = str(f.category).toUpperCase();
  const price = num(f.price);

  return {
    id,
    title,
    description: str(f.description),
    category: Object.hasOwn(CATEGORIES, category) ? category : 'OTHER',
    startAt,
    endAt: startAt !== null && endAt !== null && endAt > startAt ? endAt : null,
    timezone: validTimezone(tz) ? tz : (city?.timezone ?? DEFAULT_TIMEZONE),
    legacyDate: instant(f.date),
    legacyTime: str(f.time),
    venueName: str(f.venueName),
    address: str(f.address),
    city: str(f.city) || (city?.name ?? ''),
    citySlug: city?.slug ?? null,
    state: str(f.state) || (city?.state ?? ''),
    country: str(f.country) || (city ? 'US' : ''),
    legacyLocation: str(f.location),
    coords: coordinates(f),
    price: price !== null && price >= 0 ? price : null,
    imageUrl: safeUrl(str(f.imageUrl), true),
    externalUrl: safeUrl(str(f.externalUrl)),
    cancelled,
  };
}

export function slugify(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return slug || 'event';
}

export const eventSlug = (e: SiteEvent): string => `${slugify(e.title)}-${e.id}`;
export const eventPath = (e: SiteEvent): string => `/event/${eventSlug(e)}/`;

/** Sort key and the moment the event starts, as well as we know it. */
export const startsAt = (e: SiteEvent): number | null => e.startAt ?? e.legacyDate;

export function isPast(e: SiteEvent, now: number): boolean {
  if (e.startAt !== null) return (e.endAt ?? e.startAt + DEFAULT_DURATION) < now;
  // Without any date we cannot promise that it is still to come.
  return e.legacyDate === null || e.legacyDate + LEGACY_DAY_OVER < now;
}

export const isUpcoming = (e: SiteEvent, now: number): boolean => !e.cancelled && !isPast(e, now);

export const isIndexable = (e: SiteEvent, now: number): boolean =>
  e.startAt !== null && e.citySlug !== null && isUpcoming(e, now);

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
  const region = [e.city, e.state].filter(Boolean).join(', ');
  return [e.venueName, e.address, region].filter(Boolean).join(' · ') || e.legacyLocation;
}

export function mapUrl(e: SiteEvent): string | null {
  const text = [e.venueName, e.address, e.city, e.state].filter(Boolean).join(', ');
  const query =
    e.venueName || e.address ? text : e.coords ? `${e.coords.lat},${e.coords.lng}` : text || e.legacyLocation;
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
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
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    startDate: isoWithOffset(e.startAt, e.timezone),
    ...(e.endAt !== null && { endDate: isoWithOffset(e.endAt, e.timezone) }),
    eventStatus: `https://schema.org/${e.cancelled ? 'EventCancelled' : 'EventScheduled'}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: pageUrl,
    ...(e.description && { description: e.description }),
    ...(e.imageUrl && { image: [e.imageUrl] }),
    location: {
      '@type': 'Place',
      name: e.venueName || e.address,
      address: {
        '@type': 'PostalAddress',
        ...(e.address && { streetAddress: e.address }),
        addressLocality: e.city,
        ...(e.state && { addressRegion: e.state }),
        ...(e.country && { addressCountry: e.country }),
      },
      ...(e.coords && {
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
