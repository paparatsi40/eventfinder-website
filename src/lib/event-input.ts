// Validation and Firestore shape of an event typed in the form or imported from CSV.
// No DOM and no Firebase here.
import { EVENT_TYPES, isEventType, type EventType } from './event-types.ts';
import type { SiteEvent } from './events.ts';
import type { Location } from './geocode.ts';
import { citySlugOf, cleanCity, splitAddress, stateCode, STATES, TIMEZONES } from './places.ts';

/** The same limits as firestore.rules, except city, which is limited only here. */
export const LIMITS = { title: 200, description: 5000, venueName: 200, address: 200, city: 60 } as const;
const MAX_CITY_SLUG = 40;

const DAY = 86_400_000;
const MAX_PRICE = 100_000;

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
  city: string;
  /** Code or name. */
  state: string;
  /** One of TIMEZONES. Empty takes the one of the state, if it has only one. */
  timezone: string;
  venueName: string;
  address: string;
  /** Empty means free. */
  price: string;
}

export interface EventInput extends Omit<RawEvent, 'price' | 'endTime' | 'eventType'> {
  eventType: EventType;
  citySlug: string;
  startAt: number;
  endAt: number | null;
  price: number;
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
  const { eventType } = raw;
  if (!isEventType(eventType)) errors.push('Choose a type of event from the list.');

  const state = stateCode(raw.state);
  if (!state) errors.push('Enter a US state, such as CA or California.');
  const citySlug = state ? citySlugOf(city, state) : '';
  if (state && city && city.length <= LIMITS.city && (!citySlug || citySlug.length > MAX_CITY_SLUG)) {
    errors.push('Enter a valid city name.');
  }

  const zones = state ? STATES[state].zones : [];
  const timezone = raw.timezone || (zones.length === 1 ? zones[0] : '');
  if (state && !timezone) errors.push(`${STATES[state].name} has more than one time zone. Choose one.`);
  else if (timezone && !Object.hasOwn(TIMEZONES, timezone)) errors.push('Choose a time zone from the list.');
  const zone = Object.hasOwn(TIMEZONES, timezone) ? timezone : 'UTC'; // Only to check the date below.

  const startAt = zonedToUtc(raw.date, raw.startTime, zone);
  if (startAt === null) errors.push('Enter a valid date and start time.');
  else if (!allowPast && startAt <= now) errors.push('The event must start in the future.');
  else if (startAt > now + 730 * DAY) errors.push('The event must start within the next two years.');

  let endAt: number | null = null;
  if (startAt !== null && raw.endTime) {
    const day = dayUtc(raw.date)!;
    const endDate = raw.endTime > raw.startTime ? raw.date : new Date(day + DAY).toISOString().slice(0, 10);
    endAt = zonedToUtc(endDate, raw.endTime, zone);
    if (endAt === null) errors.push('Enter a valid end time.');
  }

  const priceText = raw.price.trim().replace(/^\$/, '');
  const price = priceText === '' ? 0 : Number(priceText);
  if (!/^(\d+(\.\d{1,2})?)?$/.test(priceText) || price > MAX_PRICE) errors.push('Enter a valid price, such as 12.50.');

  if (errors.length > 0 || startAt === null || !state || !isEventType(eventType)) return { errors, value: null };
  const { date, startTime } = raw;
  return {
    errors,
    value: {
      title, description, eventType, date, startTime, city, state, citySlug, timezone, venueName, address, startAt,
      endAt, price,
    },
  };
}

/** The same event in the city that the map service found. Null when its time zone is not certain. */
export function moveTo(e: EventInput, city: string, state: string): EventInput | null {
  const zones = STATES[state].zones;
  if (zones.length > 1 && !zones.includes(e.timezone)) return null;
  const timezone = zones.includes(e.timezone) ? e.timezone : zones[0];
  const at = (ms: number) => {
    const local = toLocal(ms, e.timezone);
    return zonedToUtc(local.date, local.time, timezone) ?? ms;
  };
  return {
    ...e,
    city,
    state,
    citySlug: citySlugOf(city, state),
    timezone,
    startAt: at(e.startAt),
    endAt: e.endAt === null ? null : at(e.endAt),
  };
}

/**
 * The fields of an event that its content decides: the canonical schema plus
 * the fields the Android app reads (date, time, location, latitude, longitude;
 * the app takes 0,0 as no coordinates). The caller adds geoPoint, the image and
 * the ownership fields.
 */
export function eventFields(e: EventInput, { coords, approximate }: Location): Record<string, unknown> {
  const { street, postalCode } = splitAddress(e.address, e.city, e.state);
  return {
    title: e.title,
    description: e.description,
    eventType: e.eventType,
    category: EVENT_TYPES[e.eventType].category,
    price: e.price,
    startAt: e.startAt,
    endAt: e.endAt,
    timezone: e.timezone,
    city: e.city,
    citySlug: e.citySlug,
    state: e.state,
    country: 'US',
    venueName: e.venueName,
    address: e.address,
    date: dayUtc(e.date),
    time: e.startTime,
    location: `${e.venueName}, ${street}, ${e.city}, ${e.state} ${postalCode}`.trim(),
    latitude: coords?.lat ?? 0,
    longitude: coords?.lng ?? 0,
    geoApproximate: approximate,
  };
}

/** Changing any of these clears the review: reviewedContentFields() in firestore.rules. */
export const REVIEWED_FIELDS = [
  'title', 'description', 'startAt', 'endAt', 'timezone', 'date', 'time', 'venueName', 'address', 'city', 'citySlug',
  'state', 'country', 'location', 'geoPoint', 'latitude', 'longitude', 'imageUrl',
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
    city: e.city,
    state: e.state,
    timezone: e.startAt !== null ? e.timezone : '',
    venueName: e.venueName,
    address: e.address || (e.venueName ? '' : e.legacyLocation),
    price: e.price ? String(e.price) : '',
  };
}
