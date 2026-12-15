// Address to coordinates with Nominatim. Its usage policy asks for at most one
// request per second, no autocomplete, cached results and visible attribution
// (in the footer of every page). The browser sends the site as Referer.
// https://operations.osmfoundation.org/policies/nominatim/
import { findCity } from './site.ts';

interface Coords {
  lat: number;
  lng: number;
}

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const PAUSE_MS = 1100;
const MAX_KM_FROM_CITY = 25;
const known = new Map<string, Promise<Coords>>();
let turn: Promise<unknown> = Promise.resolve();

function distanceKm(a: Coords, b: Coords): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return 6371 * Math.hypot(x, (b.lat - a.lat) * rad);
}

async function search(address: string, city: string): Promise<Coords | null> {
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    street: address, city, state: 'California', countrycodes: 'us', format: 'jsonv2', limit: '1',
  }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const [hit] = (await res.json()) as { lat: string; lon: string }[];
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

async function locateNow(address: string, citySlug: string): Promise<Coords> {
  const city = findCity(citySlug)!;
  const center = { lat: city.lat, lng: city.lng };
  try {
    const hit = await search(address, city.name);
    return hit && distanceKm(hit, center) <= MAX_KM_FROM_CITY ? hit : center;
  } catch {
    return center;
  }
}

/** The address, or the center of the city when it cannot be found. Never fails. */
export function locate(address: string, citySlug: string): Promise<Coords> {
  const key = `${address.toLowerCase()}|${citySlug}`;
  let result = known.get(key);
  if (!result) {
    result = turn.then(() => locateNow(address, citySlug));
    turn = result.then(() => new Promise((done) => setTimeout(done, PAUSE_MS)));
    known.set(key, result);
  }
  return result;
}
