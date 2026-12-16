// "Events near me": distances, and the place that this browser remembers. No DOM here.
// The position of a person never leaves this page: it is not stored, sent or put in an address.
import { localeOf } from './countries.ts';
import { pageLang, t } from '../i18n/index.ts';
import { slugBase } from './places.ts';

interface Point {
  lat: number;
  lng: number;
}

/** What is needed of an event. */
export interface Placed {
  lat: number | null;
  lng: number | null;
  /** "El Centro, CA" */
  city: string;
  citySlug: string | null;
  country: string;
  approximate: boolean;
}

export interface Place extends Point {
  /** "El Centro, CA". Empty when the closest event is far away. */
  name: string;
  /** The country of the closest event: it decides between miles and kilometers for the whole list. */
  country: string;
  by: 'location' | 'city';
  /** The position of the person, and not the center of the city. Only while the page is open. */
  exact?: boolean;
}

const KM_PER_MILE = 1.609344;
const usesMiles = (country: string) => country === 'US';

/** 25 miles, or 40 km. */
export const radiusKm = (country: string): number => (usesMiles(country) ? 25 * KM_PER_MILE : 40);
export const radiusText = (country: string): string => t(usesMiles(country) ? 'near.miles' : 'near.km');

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const round = (n: number, decimals: number) => Number(n.toFixed(decimals));
const pointOf = (e: Placed): Point | null => (e.lat === null || e.lng === null ? null : { lat: e.lat, lng: e.lng });

/** Sorted by distance. The events without a position go last, in their own order. */
export function byDistance<T extends Placed>(events: T[], at: Point): { event: T; km: number | null }[] {
  return events
    .map((event) => {
      const point = pointOf(event);
      return { event, km: point && distanceKm(at, point) };
    })
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || 0);
}

/** "3.2 mi away". From the center of a city only about. */
export function distanceText(km: number, country: string, approximate: boolean, lang = pageLang()): string {
  const miles = usesMiles(country);
  const n = miles ? km / KM_PER_MILE : km;
  const digits = approximate || n >= 10 ? 0 : 1;
  const shown = new Intl.NumberFormat(localeOf(country, lang), { maximumFractionDigits: digits }).format(Math.max(n, digits ? 0.1 : 1));
  const distance = `${shown} ${miles ? 'mi' : 'km'}`;
  return t(approximate ? 'near.about' : 'near.away', { distance }, lang);
}

/** The middle of the events of a city, to about a kilometer. */
export function centerOf(events: Placed[]): Point | null {
  const points = events.map(pointOf).filter((p) => p !== null);
  if (points.length === 0) return null;
  const mean = (of: (p: Point) => number) => round(points.reduce((sum, p) => sum + of(p), 0) / points.length, 2);
  return { lat: mean((p) => p.lat), lng: mean((p) => p.lng) };
}

/** Where a person is, named after the closest city with events. Null when no event has a position. */
export function placeAt(at: Point, events: Placed[]): Place | null {
  const near = byDistance(events, at).filter((x) => x.km !== null);
  if (near.length === 0) return null;
  const { country } = near[0].event;
  const named = near.find((x) => x.km! <= radiusKm(country) && x.event.citySlug !== null && x.event.city);
  return { ...at, name: named?.event.city ?? '', country, by: 'location', exact: true };
}

/** The city that a search names: "El Centro", "el centro ca". Null when there are several, or none. */
export function cityNamed(query: string, events: Placed[]): Place | null {
  const words = slugBase(query);
  const found = new Map<string, Placed[]>();
  for (const e of events) {
    if (!words || e.citySlug === null) continue;
    if (words !== slugBase(e.city) && words !== slugBase(e.city.replace(/,[^,]*$/, ''))) continue;
    found.set(e.citySlug, [...(found.get(e.citySlug) ?? []), e]);
  }
  const [group, ...others] = found.values();
  const center = group && others.length === 0 ? centerOf(group) : null;
  return center && { ...center, name: group[0].city, country: group[0].country, by: 'city' };
}

/**
 * What the next visit needs: the closest city, with the middle of its events, and not where the
 * person is. Far from any event there is no such city, and another one would give false distances:
 * then it is the position to one decimal, about 10 km.
 */
export function toRemember(place: Place, events: Placed[]): Place {
  const { name, country, by } = place;
  const center = name ? centerOf(events.filter((e) => e.city === name && e.country === country)) : null;
  return { ...(center ?? { lat: round(place.lat, 1), lng: round(place.lng, 1) }), name, country, by };
}

/** The inline script of Browse.astro reads it too. */
const KEY = 'near';

export function recallPlace(): Place | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Place | null;
    const good = p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && typeof p.name === 'string' && typeof p.country === 'string';
    return good ? { lat: p.lat, lng: p.lng, name: p.name, country: p.country, by: p.by === 'city' ? 'city' : 'location' } : null;
  } catch {
    return null; // Without storage, or with something else in it.
  }
}

export function rememberPlace(place: Place | null): void {
  try {
    if (place) localStorage.setItem(KEY, JSON.stringify(place));
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage, the next visit starts from zero.
  }
}
