// Validation and Firestore shape of an event typed in the form or imported from CSV.
// No DOM and no Firebase here.
import { pageLang, t, type Key } from '../i18n/index.ts';
import { DAY, dayText, dayUtc, endDay, spanOf, toLocal, zonedToUtc } from './clock.ts';
import { COUNTRIES, countryName, isActive, type CountryCode } from './countries.ts';
import { EVENT_TYPES, isEventType, type EventType } from './event-types.ts';
import { formatShort, parseEventData, type SiteEvent } from './events.ts';
import type { Location } from './geocode.ts';
import { citySlugOf, cleanCity, splitAddress } from './places.ts';
import { regionOf, regionsOf } from './regions.ts';
import { onlyZone } from './timezones.ts';

/** The same limits as firestore.rules, except city, which is limited only here. */
export const LIMITS = { title: 200, description: 5000, venueName: 200, address: 200, city: 60, postalCode: 12, price: 60 } as const;
const MAX_CITY_SLUG = 100;

/** The longest event, from its first day to the last one. */
const MAX_DAYS = 366;

export interface RawEvent {
  title: string;
  description: string;
  /** One of EVENT_TYPES. */
  eventType: string;
  /** YYYY-MM-DD */
  date: string;
  /** YYYY-MM-DD, the last day it opens. Empty, or the same as the date: it lasts one day. */
  endDate: string;
  /** HH:MM, 24 hours */
  startTime: string;
  /** HH:MM or empty. Not later than the start means the next day: endDay in clock.ts. */
  endTime: string;
  /** Two letters. */
  country: string;
  city: string;
  /** Code or name of the state, province... */
  state: string;
  postalCode: string;
  /** One of the zones of the country. Empty: to be found out from the place. */
  timezone: string;
  venueName: string;
  address: string;
  /** Any text. Empty means free. */
  price: string;
}

export interface EventInput extends Omit<RawEvent, 'price' | 'eventType' | 'country'> {
  eventType: EventType;
  country: CountryCode;
  citySlug: string;
  startAt: number;
  endAt: number | null;
  /** For the app, which only knows numbers. */
  price: number;
  /** What people read. Empty when the number is enough: free, or US dollars. */
  priceText: string;
}

/**
 * The price as written, and the number that the app shows. No currency is assumed,
 * except that a number alone in the US has always meant dollars.
 */
export function readPrice(text: string, country: string): { price: number; priceText: string } {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (/^(?:[$]?\s?0+(?:[.,]0+)?|free|gratis)?$/i.test(clean)) return { price: 0, priceText: '' };
  if (country === 'US' && /^[$]?\d+(?:\.\d{1,2})?$/.test(clean)) return { price: Number(clean.replace('$', '')), priceText: '' };
  const digits = clean.match(/\d[\d.,]*/)?.[0].replace(/[.,]+$/, '') ?? '';
  // "1,200.50", "1.200,50", "25.000": the last mark is decimal unless three digits follow it.
  const [, whole = digits, decimals = ''] = digits.match(/^(.*)[.,](\d{1,2}|\d{4,})$/) ?? [];
  return { price: Number(`${whole.replace(/[.,]/g, '')}.${decimals || 0}`) || 0, priceText: clean };
}

type When = Pick<RawEvent, 'date' | 'endDate' | 'startTime' | 'endTime'>;

/** Start and end of the local times in a time zone. Null when a time does not exist. */
function instants(e: When, zone: string) {
  const startAt = zonedToUtc(e.date, e.startTime, zone);
  if (startAt === null || !e.endTime) return { startAt, endAt: null };
  return { startAt, endAt: zonedToUtc(endDay(e.date, e.endDate, e.startTime, e.endTime), e.endTime, zone) };
}

/** How an event of several days is understood: open every day, or without a break. Empty for one day. */
export function daysExplained(when: When, country: string): string {
  const { startAt, endAt } = instants(when, 'UTC');
  const e = parseEventData('preview', { title: '-', startAt, endAt, timezone: 'UTC', country });
  return e?.span ? t(e.span.daily ? 'form.daily' : 'form.nonstop', { when: formatShort(e, startAt!) }) : '';
}

/**
 * Without a time zone, and in a place that may have several, the value has an empty one and
 * its instants are provisional: withZone completes it.
 */
export function validateEvent(
  raw: RawEvent,
  now: number,
  { allowPast = false } = {},
): { errors: string[]; value: EventInput | null } {
  const errors: string[] = [];
  const add = (key: Key, vars?: Record<string, string | number>) => errors.push(t(key, vars));
  const text = (name: keyof typeof LIMITS, key: Key, required: boolean) => {
    const label = t(key);
    const value = raw[name].trim();
    if (required && !value) add('form.required', { label });
    if (value.length > LIMITS[name]) add('form.tooLong', { label, max: LIMITS[name] });
    return value;
  };
  const title = text('title', 'form.title', true);
  const description = text('description', 'form.description', false);
  const venueName = text('venueName', 'form.venue', true);
  const address = text('address', 'form.address', true);
  const city = cleanCity(text('city', 'form.city', true));
  const postalCode = text('postalCode', 'form.postalCode', false);
  text('price', 'form.price', false);
  const { eventType } = raw;
  if (!isEventType(eventType)) add('form.badType');

  const country = isActive(raw.country) ? raw.country : null;
  if (!country) add('form.badCountry');
  const state = country && regionOf(country, raw.state);
  if (country === 'US' && !state) add('form.badState');
  else if (country && !state) add('form.badRegion', { country: countryName(country, pageLang()), example: exampleRegion(country) });
  const citySlug = country && state ? citySlugOf(city, state, country) : '';
  if (state && city && city.length <= LIMITS.city && (!citySlug || citySlug.length > MAX_CITY_SLUG)) {
    add('form.badCity');
  }

  const zones = country ? COUNTRIES[country].zones : [];
  const timezone = raw.timezone || (country && state ? (onlyZone(country, state) ?? '') : '');
  if (country && timezone && !zones.includes(timezone)) add('form.badZone');
  const zone = zones.includes(timezone) ? timezone : (zones[0] ?? 'UTC'); // Only to check the date below.

  const { startAt, endAt } = instants(raw, zone);
  const [first, last] = [dayUtc(raw.date), dayUtc(raw.endDate)];
  const several = first !== null && last !== null && last > first;
  if (startAt === null) add('form.badStart');
  // What lasts several days can be published while it lasts.
  else if (!allowPast && ((several && endAt) || startAt) <= now - (timezone ? 0 : DAY / 2)) add('form.pastStart');
  else if (startAt > now + 730 * DAY) add('form.farStart');
  if (startAt !== null && raw.endTime && endAt === null) add('form.badEnd');
  if (raw.endDate && first !== null && (last === null || last < first || last > first + MAX_DAYS * DAY)) add('form.badEndDate');
  else if (several && !raw.endTime) add('form.noEndTime');

  if (errors.length > 0 || startAt === null || !country || !state || !isEventType(eventType)) return { errors, value: null };
  const { date, startTime, endTime } = raw;
  const endDate = several ? raw.endDate : '';
  return {
    errors,
    value: {
      title, description, eventType, date, endDate, startTime, endTime, country, city, state, postalCode, citySlug, timezone,
      venueName, address, startAt, endAt, ...readPrice(raw.price, country),
    },
  };
}

/** One that people recognize. */
const exampleRegion = (country: CountryCode): string => regionsOf(country)[0]?.name ?? '';

/** The same local times in another time zone. Null when one of them does not exist there. */
export function withZone(e: EventInput, timezone: string): EventInput | null {
  const { startAt, endAt } = instants(e, timezone);
  return startAt === null || (e.endTime && endAt === null) ? null : { ...e, timezone, startAt, endAt };
}

/** The same event in the city that the map service found. Its time zone has to be found out again. */
export const moveTo = (e: EventInput, city: string, state: string): EventInput => ({
  ...e, city, state, citySlug: citySlugOf(city, state, e.country), timezone: '',
});

/**
 * The fields of an event that its content decides: the canonical schema plus
 * the fields the Android app reads (date, time, location, latitude, longitude;
 * the app takes 0,0 as no coordinates). The caller adds geoPoint, the image and
 * the ownership fields.
 */
export function eventFields(e: EventInput, { coords, approximate }: Location): Record<string, unknown> {
  const written = splitAddress(e.address, e.city, e.state, e.country);
  const postalCode = e.postalCode || written.postalCode;
  const country = e.country === 'US' ? '' : `, ${countryName(e.country, COUNTRIES[e.country].language)}`;
  return {
    title: e.title,
    description: e.description,
    eventType: e.eventType,
    category: EVENT_TYPES[e.eventType].category,
    price: e.price,
    priceText: e.priceText,
    startAt: e.startAt,
    endAt: e.endAt,
    timezone: e.timezone,
    city: e.city,
    citySlug: e.citySlug,
    state: e.state,
    country: e.country,
    postalCode: e.postalCode,
    venueName: e.venueName,
    address: e.address,
    date: dayUtc(e.date),
    // Only for several days. The lists ask for it to find the events that began before: src/lib/live.ts.
    endDate: e.endAt !== null ? (spanOf(e.startAt, e.endAt, e.timezone)?.last ?? null) : null,
    time: e.startTime,
    location: `${e.venueName}, ${written.street}, ${e.city}, ${e.state} ${postalCode}`.trim() + country,
    latitude: coords?.lat ?? 0,
    longitude: coords?.lng ?? 0,
    geoApproximate: approximate,
  };
}

/** Changing any of these clears the review: reviewedContentFields() in firestore.rules. */
export const REVIEWED_FIELDS = [
  'title', 'description', 'startAt', 'endAt', 'timezone', 'date', 'time', 'venueName', 'address', 'city', 'citySlug',
  'state', 'country', 'postalCode', 'location', 'geoPoint', 'latitude', 'longitude', 'imageUrl',
] as const;

/** Fields that only a new event gets. curatedUrl: undefined makes a user event. */
export const newEventFields = (organizerId: string, now: number, curatedUrl?: string | null) => ({
  organizerId,
  createdAt: now,
  status: 'published',
  reviewed: false,
  source: curatedUrl === undefined ? 'user' : 'curated',
  externalUrl: curatedUrl ?? null,
  attendeeCount: 0,
  views: 0,
  shares: 0,
  clicks: 0,
});

/** Form values for an existing event, including old ones that lack the new fields. */
export function toRaw(e: SiteEvent): RawEvent {
  const start = e.startAt !== null ? toLocal(e.startAt, e.timezone) : null;
  return {
    title: e.title,
    description: e.description,
    eventType: e.eventType,
    date: start?.date ?? (e.legacyDate !== null ? new Date(e.legacyDate).toISOString().slice(0, 10) : ''),
    endDate: e.span ? dayText(e.span.last) : '',
    startTime: start?.time ?? (/^\d{2}:\d{2}$/.test(e.legacyTime) ? e.legacyTime : ''),
    endTime: e.endAt !== null ? toLocal(e.endAt, e.timezone).time : '',
    country: e.country,
    city: e.city,
    state: e.state,
    // At the end of the address, it stays there.
    postalCode: splitAddress(e.address, e.city, e.state, e.country).postalCode ? '' : e.postalCode,
    timezone: e.startAt !== null ? e.timezone : '',
    venueName: e.venueName,
    address: e.address || (e.venueName ? '' : e.legacyLocation),
    price: e.priceText || (e.price ? String(e.price) : ''),
  };
}
