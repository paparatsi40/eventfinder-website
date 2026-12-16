// Validation and Firestore shape of an event typed in the form or imported from CSV.
// No DOM and no Firebase here.
import { COUNTRIES, countryName, isActive, type CountryCode } from './countries.ts';
import { EVENT_TYPES, isEventType, type EventType } from './event-types.ts';
import type { SiteEvent } from './events.ts';
import type { Location } from './geocode.ts';
import { citySlugOf, cleanCity, splitAddress } from './places.ts';
import { regionOf, regionsOf } from './regions.ts';
import { onlyZone } from './timezones.ts';

/** The same limits as firestore.rules, except city, which is limited only here. */
export const LIMITS = { title: 200, description: 5000, venueName: 200, address: 200, city: 60, postalCode: 12, price: 60 } as const;
const MAX_CITY_SLUG = 100;

const DAY = 86_400_000;

export interface RawEvent {
  title: string;
  description: string;
  /** One of EVENT_TYPES. */
  eventType: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, 24 hours */
  startTime: string;
  /** HH:MM or empty. Not later than the start means the next day. */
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

/** Local date and time in a time zone. */
export function toLocal(ms: number, timeZone: string): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** UTC midnight of a calendar day, or null when the day does not exist. */
function dayUtc(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date) ? ms : null;
}

/** The instant of a local time, or null when it does not exist (spring clock change). */
export function zonedToUtc(date: string, time: string, timeZone: string): number | null {
  const day = dayUtc(date);
  if (day === null || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wanted = Date.parse(`${date}T${time}:00Z`);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const local = toLocal(guess, timeZone);
    guess += wanted - Date.parse(`${local.date}T${local.time}:00Z`);
  }
  const check = toLocal(guess, timeZone);
  return check.date === date && check.time === time ? guess : null;
}

/** Start and end of the local times in a time zone. Null when a time does not exist. */
function instants(e: { date: string; startTime: string; endTime: string }, zone: string) {
  const startAt = zonedToUtc(e.date, e.startTime, zone);
  if (startAt === null || !e.endTime) return { startAt, endAt: null };
  const endDate = e.endTime > e.startTime ? e.date : new Date(dayUtc(e.date)! + DAY).toISOString().slice(0, 10);
  return { startAt, endAt: zonedToUtc(endDate, e.endTime, zone) };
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
  const text = (name: keyof typeof LIMITS, label: string, required: boolean) => {
    const value = raw[name].trim();
    if (required && !value) errors.push(`${label} is required.`);
    if (value.length > LIMITS[name]) errors.push(`${label} is longer than ${LIMITS[name]} characters.`);
    return value;
  };
  const title = text('title', 'Title', true);
  const description = text('description', 'Description', false);
  const venueName = text('venueName', 'Venue', true);
  const address = text('address', 'Address', true);
  const city = cleanCity(text('city', 'City', true));
  const postalCode = text('postalCode', 'Postal code', false);
  text('price', 'Price', false);
  const { eventType } = raw;
  if (!isEventType(eventType)) errors.push('Choose a type of event from the list.');

  const country = isActive(raw.country) ? raw.country : null;
  if (!country) errors.push('Choose a country from the list.');
  const state = country && regionOf(country, raw.state);
  if (country === 'US' && !state) errors.push('Enter a US state, such as CA or California.');
  else if (country && !state) errors.push(`Enter a region of ${countryName(country, 'en')} from the list, such as ${exampleRegion(country)}.`);
  const citySlug = country && state ? citySlugOf(city, state, country) : '';
  if (state && city && city.length <= LIMITS.city && (!citySlug || citySlug.length > MAX_CITY_SLUG)) {
    errors.push('Enter a valid city name.');
  }

  const zones = country ? COUNTRIES[country].zones : [];
  const timezone = raw.timezone || (country && state ? (onlyZone(country, state) ?? '') : '');
  if (country && timezone && !zones.includes(timezone)) errors.push('Choose a time zone from the list.');
  const zone = zones.includes(timezone) ? timezone : (zones[0] ?? 'UTC'); // Only to check the date below.

  const { startAt, endAt } = instants(raw, zone);
  if (startAt === null) errors.push('Enter a valid date and start time.');
  else if (!allowPast && startAt <= now - (timezone ? 0 : DAY / 2)) errors.push('The event must start in the future.');
  else if (startAt > now + 730 * DAY) errors.push('The event must start within the next two years.');
  if (startAt !== null && raw.endTime && endAt === null) errors.push('Enter a valid end time.');

  if (errors.length > 0 || startAt === null || !country || !state || !isEventType(eventType)) return { errors, value: null };
  const { date, startTime, endTime } = raw;
  return {
    errors,
    value: {
      title, description, eventType, date, startTime, endTime, country, city, state, postalCode, citySlug, timezone, venueName,
      address, startAt, endAt, ...readPrice(raw.price, country),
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
