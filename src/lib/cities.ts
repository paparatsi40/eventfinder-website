// City pages, derived from the events.
import { isIndexable, isUpcoming, type SiteEvent } from './events.ts';

/** With fewer events a city page is too thin for search engines. */
const MIN_INDEXABLE_EVENTS = 3;

export interface City {
  slug: string;
  name: string;
  state: string;
  country: string;
  /** Upcoming events, in the order given. */
  events: SiteEvent[];
  indexable: boolean;
}

/** The spelling that most events use. */
function commonName(events: SiteEvent[]): string {
  const count = new Map<string, number>();
  for (const e of events) count.set(e.city, (count.get(e.city) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0][0];
}

/** The cities of each country, the country with most events first. */
export function byCountry(cities: City[]): { country: string; cities: City[] }[] {
  const groups = new Map<string, City[]>();
  for (const c of cities) groups.set(c.country, [...(groups.get(c.country) ?? []), c]);
  const count = (list: City[]) => list.reduce((n, c) => n + c.events.length, 0);
  return [...groups].map(([country, list]) => ({ country, cities: list })).sort((a, b) => count(b.cities) - count(a.cities));
}

/** Cities with upcoming events, the ones with most events first. */
export function upcomingCities(events: SiteEvent[], now: number): City[] {
  const groups = new Map<string, SiteEvent[]>();
  for (const e of events) {
    if (e.citySlug === null || !isUpcoming(e, now)) continue;
    groups.set(e.citySlug, [...(groups.get(e.citySlug) ?? []), e]);
  }
  return [...groups]
    .map(([slug, group]) => ({
      slug,
      name: commonName(group),
      state: group[0].state,
      country: group[0].country,
      events: group,
      // Only reviewed and curated events count, so that nobody can get a page
      // indexed by posting three events.
      indexable: group.filter((e) => isIndexable(e, now)).length >= MIN_INDEXABLE_EVENTS,
    }))
    .sort((a, b) => b.events.length - a.events.length || a.name.localeCompare(b.name));
}
