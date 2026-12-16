// /events.json: every upcoming event, for the search box and the map.
import { EVENT_TYPES, type EventType } from './event-types.ts';
import { endsAt, eventPath, formatCity, formatDate, formatPlace, formatPrice, formatShort, formatTime, formatWhere, type SiteEvent } from './events.ts';
import { COUNTRIES, countryName, isCountry } from './countries.ts';
import { slugBase, STATES } from './places.ts';

export interface FeedEvent {
  id: string;
  path: string;
  title: string;
  /** The whole date and time, for the map. */
  when: string;
  /** What the cards show. */
  short: string;
  where: string;
  price: string;
  type: EventType;
  image: string | null;
  citySlug: string | null;
  city: string;
  country: string;
  /** The field "date": the calendar day at UTC midnight. */
  day: number;
  /** The moment it stops being upcoming. */
  end: number;
  lat: number | null;
  lng: number | null;
  approximate: boolean;
  /** Normalized text to search in. */
  text: string;
}

/** Long descriptions are cut in the search text, to keep the file small. */
const MAX_DESCRIPTION = 1000;

/** Words without accents, case or punctuation. */
const normalize = (text: string): string => slugBase(text).replaceAll('-', ' ');

/** The region and the country, so that "baja california" and "méxico" find their events. */
const placeNames = (e: SiteEvent): string =>
  e.country === 'US'
    ? (STATES[e.state]?.name ?? '')
    : [isCountry(e.country) ? COUNTRIES[e.country].codes?.[e.state] : '', ...['en', 'es'].map((l) => countryName(e.country, l))].join(' ');

export const toFeed = (e: SiteEvent, now = Date.now()): FeedEvent => ({
  id: e.id,
  path: eventPath(e),
  title: e.title,
  when: [formatDate(e), formatTime(e)].filter(Boolean).join(' · '),
  short: formatShort(e, now),
  where: formatWhere(e),
  price: formatPrice(e),
  type: e.eventType,
  image: e.imageUrl,
  citySlug: e.citySlug,
  city: formatCity(e, false),
  country: e.country,
  day: e.legacyDate ?? 0,
  end: endsAt(e) ?? 0,
  lat: e.coords?.lat ?? null,
  lng: e.coords?.lng ?? null,
  approximate: e.approximate,
  text: normalize(
    [
      e.title, EVENT_TYPES[e.eventType].name, formatPlace(e), e.legacyLocation, placeNames(e),
      e.description.slice(0, MAX_DESCRIPTION),
    ].join(' '),
  ),
});

/** Every word must start a word of the event: "art" finds "Arts" but not "party". */
export function matches(e: FeedEvent, query: string): boolean {
  const text = ` ${e.text}`;
  return normalize(query)
    .split(' ')
    .every((word) => text.includes(` ${word}`));
}
