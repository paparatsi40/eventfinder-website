// /events.json: every upcoming event, for the search box and the map.
import { CATEGORIES, endsAt, eventPath, formatDate, formatPlace, formatTime, type SiteEvent } from './events.ts';
import { slugBase, STATES } from './places.ts';

export interface FeedEvent {
  path: string;
  title: string;
  when: string;
  place: string;
  category: string;
  image: string | null;
  citySlug: string | null;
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

export const toFeed = (e: SiteEvent): FeedEvent => ({
  path: eventPath(e),
  title: e.title,
  when: [formatDate(e), formatTime(e)].filter(Boolean).join(' · '),
  place: formatPlace(e),
  category: CATEGORIES[e.category],
  image: e.imageUrl,
  citySlug: e.citySlug,
  end: endsAt(e) ?? 0,
  lat: e.coords?.lat ?? null,
  lng: e.coords?.lng ?? null,
  approximate: e.approximate,
  text: normalize(
    [
      e.title, CATEGORIES[e.category], formatPlace(e), e.legacyLocation, STATES[e.state]?.name,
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
