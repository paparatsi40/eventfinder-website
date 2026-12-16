// Address to coordinates with Nominatim. Its usage policy asks for at most one
// request per second, no autocomplete, cached results and visible attribution
// (in the footer of every page). The browser sends the site as Referer.
// https://operations.osmfoundation.org/policies/nominatim/
import { PILOT_CITIES, slugBase, stateCode } from './places.ts';

export interface Coords {
  lat: number;
  lng: number;
}

export interface Location {
  /** Null when not even the city could be placed. */
  coords: Coords | null;
  /** The center of the city stands in for the address. */
  approximate: boolean;
}

export type Lookup =
  | { kind: 'ok'; location: Location }
  /** The address exists, but in another city or state. */
  | { kind: 'elsewhere'; city: string; state: string; there: Location; here: Location }
  | { kind: 'unknown-city'; location: Location };

interface Hit {
  lat: string;
  lon: string;
  /** 26 and above are streets, buildings and the like; below are areas. */
  place_rank: number;
  address?: Record<string, string>;
}

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const PAUSE_MS = 1100;
const STREET_RANK = 26;
const MAX_KM_FROM_CITY = 40;
/** From the most to the least like what people write as the city. */
const CITY_FIELDS = [
  'city', 'town', 'village', 'hamlet', 'municipality', 'borough', 'suburb', 'city_district', 'neighbourhood',
];

let turn: Promise<unknown> = Promise.resolve();

/** One request at a time, with the pause the policy asks for. Throws when the service fails. */
function search(params: Record<string, string>): Promise<Hit | null> {
  const request = turn.then(async () => {
    const url = new URL(ENDPOINT);
    url.search = new URLSearchParams({
      ...params, countrycodes: 'us,pr', format: 'jsonv2', addressdetails: '1', limit: '1', 'accept-language': 'en',
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Nominatim answered ${res.status}`);
    return ((await res.json()) as Hit[])[0] ?? null;
  });
  turn = request.catch(() => null).then(() => new Promise((done) => setTimeout(done, PAUSE_MS)));
  return request;
}

const coordsOf = (hit: Hit): Coords => ({ lat: Number(hit.lat), lng: Number(hit.lon) });

function distanceKm(a: Coords, b: Coords): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return 6371 * Math.hypot(x, (b.lat - a.lat) * rad);
}

const cityKey = (name: string) => slugBase(name.replace(/^(city|town|village) of /i, '')).replace(/^saint-/, 'st-');

const pilotCenter = (city: string, state: string): Coords | null => {
  const pilot = state === 'CA' && PILOT_CITIES.find((c) => cityKey(c.name) === cityKey(city));
  return pilot ? { lat: pilot.lat, lng: pilot.lng } : null;
};

async function findCenter(city: string, state: string): Promise<Coords | null> {
  const known = pilotCenter(city, state);
  if (known) return known;
  const hit = await search({ city, state });
  return hit && hit.place_rank < STREET_RANK ? coordsOf(hit) : null;
}

async function lookUpNow(address: string, city: string, state: string): Promise<Lookup> {
  const isStreet = (hit: Hit | null) => (hit && hit.place_rank >= STREET_RANK ? hit : null);
  const hit =
    isStreet(await search({ street: address, city, state })) ??
    isStreet(await search({ q: `${address}, ${city}, ${state}` }));

  if (hit) {
    const coords = coordsOf(hit);
    const names = CITY_FIELDS.map((f) => hit.address?.[f]).filter((x): x is string => Boolean(x));
    const foundState =
      stateCode(hit.address?.['ISO3166-2-lvl4']?.replace('US-', '') ?? '') ?? stateCode(hit.address?.state ?? '');
    const sameState = foundState === null || foundState === state;
    if (sameState && names.some((n) => cityKey(n) === cityKey(city))) {
      return { kind: 'ok', location: { coords, approximate: false } };
    }
    // What to save if the organizer keeps the city as written.
    const center = await findCenter(city, state);
    const near = center !== null && distanceKm(coords, center) <= MAX_KM_FROM_CITY;
    const here: Location = near ? { coords, approximate: false } : { coords: center, approximate: center !== null };
    // Outside any city the result has no name to compare.
    if (sameState && names.length === 0) {
      return { kind: center ? 'ok' : 'unknown-city', location: here };
    }
    return {
      kind: 'elsewhere',
      city: names[0] ?? city,
      state: foundState ?? state,
      there: { coords, approximate: false },
      here,
    };
  }
  const center = await findCenter(city, state);
  return center
    ? { kind: 'ok', location: { coords: center, approximate: true } }
    : { kind: 'unknown-city', location: { coords: null, approximate: false } };
}

const known = new Map<string, Promise<Lookup>>();

/** Never fails: without the service, the event is saved with the city center if known. */
export function lookUp(address: string, city: string, state: string): Promise<Lookup> {
  const key = [address, city, state].join('|').toLowerCase();
  let result = known.get(key);
  if (!result) {
    result = lookUpNow(address, city, state).catch((error): Lookup => {
      console.warn('Geocoding is not available', error);
      known.delete(key);
      const center = pilotCenter(city, state);
      return { kind: 'ok', location: { coords: center, approximate: center !== null } };
    });
    known.set(key, result);
  }
  return result;
}
