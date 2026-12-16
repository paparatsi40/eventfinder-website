// Address to coordinates. In this order: Nominatim with the address, Nominatim
// with the name of the venue, Photon with the address, and the center of the city.
//
// Nominatim asks for at most one request per second, no autocomplete, cached
// results and visible attribution (in the footer of every page).
// https://operations.osmfoundation.org/policies/nominatim/
// Photon (komoot) needs no key and asks for fair, occasional use. Its data is
// OpenStreetMap too. https://photon.komoot.io/
import { COUNTRIES, countryName, isCountry, type Country, type CountryCode } from './countries.ts';
import { PILOT_CITIES, slugBase, splitAddress } from './places.ts';
import { regionOf, regionOfIso, regionsOf } from './regions.ts';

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

/** Where an event is, as written. */
export interface Place {
  venueName: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode?: string;
}

export type Lookup =
  | { kind: 'ok'; location: Location }
  /** The address exists, but in another city or state. */
  | { kind: 'elsewhere'; city: string; state: string; there: Location; here: Location }
  | { kind: 'unknown-city'; location: Location };

/** A result of either service. */
interface Hit {
  coords: Coords;
  /** A street, a number or a building; not a city, a county or a postal code. */
  exact: boolean;
  name: string;
  number: string;
  street: string;
  /** From the most to the least like what people write as the city. */
  cities: string[];
  state: string | null;
}

const PAUSE_MS = 1100;
const STREET_RANK = 26;
const MAX_KM_FROM_CITY = 40;
const CITY_FIELDS = [
  'city', 'town', 'village', 'hamlet', 'municipality', 'borough', 'suburb', 'city_district', 'neighbourhood',
];

let turn: Promise<unknown> = Promise.resolve();

/** One request at a time, with the pause that Nominatim asks for. Throws when the service fails. */
function request<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  const answer = turn.then(async () => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(params).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`${url.host} answered ${res.status}`);
    return (await res.json()) as T;
  });
  turn = answer.catch(() => null).then(() => new Promise((done) => setTimeout(done, PAUSE_MS)));
  return answer;
}

interface NominatimResult {
  lat: string;
  lon: string;
  /** 26 and above are streets, buildings and the like; below are areas. */
  place_rank: number;
  category?: string;
  name?: string;
  address?: Record<string, string>;
}

/** In some countries the region that people use is not the first level of the map. */
function regionIn(country: CountryCode, address: Record<string, string>): string | null {
  const codes = Object.keys(address).filter((k) => k.startsWith('ISO3166-2-')).map((k) => regionOfIso(country, address[k]));
  const names = ['state', 'province', 'state_district', 'region', 'county'].map((k) => regionOf(country, address[k] ?? ''));
  return [...codes, ...names].find(Boolean) ?? null;
}

async function nominatim(country: CountryCode, params: Record<string, string>): Promise<Hit | null> {
  const [found] = await request<NominatimResult[]>('https://nominatim.openstreetmap.org/search', {
    ...params, countrycodes: country === 'US' ? 'us,pr' : country.toLowerCase(), format: 'jsonv2', addressdetails: '1', limit: '1',
    'accept-language': COUNTRIES[country].language,
  });
  if (!found) return null;
  const a = found.address ?? {};
  return {
    coords: { lat: Number(found.lat), lng: Number(found.lon) },
    exact: found.place_rank >= STREET_RANK && found.category !== 'boundary',
    name: found.name ?? '',
    number: a.house_number ?? '',
    street: a.road ?? '',
    cities: CITY_FIELDS.map((f) => a[f]).filter(Boolean),
    state: regionIn(country, a),
  };
}

interface PhotonResult {
  features?: {
    geometry: { coordinates: [number, number] };
    properties: Record<string, string | undefined>;
  }[];
}

async function photon(country: CountryCode, q: string): Promise<Hit | null> {
  // It speaks no Spanish; "default" is the language of the place.
  const lang = COUNTRIES[country].language === 'en' ? 'en' : 'default';
  const found = (await request<PhotonResult>('https://photon.komoot.io/api/', { q, limit: '1', lang })).features?.[0];
  if (!found) return null;
  const p = found.properties;
  if (p.countrycode && p.countrycode !== country && !(country === 'US' && p.countrycode === 'PR')) return null;
  const [lng, lat] = found.geometry.coordinates;
  return {
    coords: { lat, lng },
    exact: p.type === 'house' || p.type === 'street',
    name: p.name ?? '',
    number: p.housenumber ?? '',
    street: p.street ?? (p.type === 'street' ? (p.name ?? '') : ''),
    cities: [p.city, p.locality, p.district].filter((x): x is string => Boolean(x)),
    state: regionOf(country, p.state ?? '') ?? regionOf(country, p.county ?? ''),
  };
}

function distanceKm(a: Coords, b: Coords): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return 6371 * Math.hypot(x, (b.lat - a.lat) * rad);
}

const cityKey = (name: string) =>
  slugBase(name.replace(/^((city|town|village|shire) of|(ciudad|municipio|distrito|cant[oó]n)( de)?|cd\.?|heroica( ciudad de)?) /i, '')).replace(/^saint-/, 'st-');
const isIn = (hit: Hit, city: string) => hit.cities.some((c) => cityKey(c) === cityKey(city));

/** "Home" must not find "Home Depot", nor "Community Center" the one of another name. */
function sameVenue(hit: Hit, venueName: string): boolean {
  const [short, long] = [slugBase(hit.name), slugBase(venueName)].sort((a, b) => a.length - b.length);
  return short === long || (short.split('-').length >= 3 && `-${long}-`.includes(`-${short}-`));
}

/** The same word, or one letter away from it when it is long. */
function alike(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return [[1, 1], [1, 0], [0, 1]].some(([x, y]) => a.slice(i + x) === b.slice(i + y));
}

/** Words that say nothing about which street it is. */
const COMMON = new Set(
  ('n s e w north south east west st street ave avenue rd road dr drive ln lane blvd boulevard ct court way pl place hwy ' +
    'highway cir circle the calle avenida av ave blvd bulevar boulevard calzada calz carretera carr camino paseo pasaje psje jiron jr ' +
    'carrera cra kr transversal diagonal esquina esq col colonia barrio de del la el los las y no num numero').split(' '),
);

/** Photon always answers something similar, so its answer needs checking. */
function sameStreet(hit: Hit, street: string, language: Country['language']): boolean {
  const words = (text: string) => slugBase(text).split('-').filter((w) => w && !COMMON.has(w));
  const all = words(street);
  // "123 Main St", but "Avenida Reforma 123".
  const at = language === 'en' ? 0 : all.length - 1;
  const number = /^\d/.test(all[at] ?? '') && (language === 'en' || all.length > 1) ? all[at] : '';
  if (hit.number && slugBase(hit.number) !== number) return false;
  const wanted = number ? all.filter((_, i) => i !== at) : all;
  const found = words(hit.street);
  return found.length > 0 && found.every((w) => wanted.some((x) => alike(w, x)));
}

const pilotCenter = (country: string, city: string, state: string): Coords | null => {
  const pilot = country === 'US' && state === 'CA' && PILOT_CITIES.find((c) => cityKey(c.name) === cityKey(city));
  return pilot ? { lat: pilot.lat, lng: pilot.lng } : null;
};

async function lookUpNow(place: Place): Promise<{ result: Lookup; failed: boolean }> {
  const { venueName, address, city, state } = place;
  const country = isCountry(place.country) ? place.country : 'US';
  const { language } = COUNTRIES[country];
  // The services know the names better than the short codes, which only people in the country use.
  const region = country === 'US' ? state : (regionsOf(country).find((r) => r.id === state)?.name ?? state);
  const land = country === 'US' ? '' : `, ${countryName(country, language)}`;
  let failed = false;
  /** A service that is down counts as one that found nothing. */
  const attempt = async (search: Promise<Hit | null>, accept: (hit: Hit) => boolean): Promise<Hit | null> => {
    try {
      const hit = await search;
      return hit && accept(hit) ? hit : null;
    } catch (error) {
      console.warn('Geocoding is not available', error);
      failed = true;
      return null;
    }
  };
  const findCenter = async () =>
    pilotCenter(country, city, state) ?? (await attempt(nominatim(country, { city, state: region }), (h) => !h.exact))?.coords ?? null;

  const written = splitAddress(address, city, state, country);
  const { street } = written;
  const postalCode = place.postalCode || written.postalCode;
  const hit =
    (await attempt(
      nominatim(country, { street, city, state: region, ...(postalCode && { postalcode: postalCode }) }),
      (h) => h.exact,
    )) ??
    (venueName
      ? await attempt(nominatim(country, { q: `${venueName}, ${city}, ${region}` }), (h) => h.exact && sameVenue(h, venueName))
      : null) ??
    (await attempt(
      photon(country, `${street}, ${city}, ${region} ${postalCode}`.trim() + land),
      (h) => h.exact && h.state === state && isIn(h, city) && sameStreet(h, street, language),
    ));

  const answer = (result: Lookup) => ({ result, failed });
  if (hit) {
    const exact: Location = { coords: hit.coords, approximate: false };
    const sameState = hit.state === null || hit.state === state;
    if (sameState && isIn(hit, city)) return answer({ kind: 'ok', location: exact });
    // What to save if the organizer keeps the city as written.
    const center = await findCenter();
    const near = center !== null && distanceKm(hit.coords, center) <= MAX_KM_FROM_CITY;
    const here: Location = near ? exact : { coords: center, approximate: center !== null };
    // Outside any city the result has no name to compare.
    if (sameState && hit.cities.length === 0) return answer({ kind: center ? 'ok' : 'unknown-city', location: here });
    return answer({
      kind: 'elsewhere', city: hit.cities[0] ?? city, state: hit.state ?? state, there: exact, here,
    });
  }
  const center = await findCenter();
  // While a service is down, a city that is not found may well exist.
  return answer({ kind: center || failed ? 'ok' : 'unknown-city', location: { coords: center, approximate: center !== null } });
}

const known = new Map<string, Promise<Lookup>>();

/** Never fails. Without any service, it gives the center of the city if known. */
export function lookUp(place: Place): Promise<Lookup> {
  const key = [place.venueName, place.address, place.city, place.state, place.country, place.postalCode].join('|').toLowerCase();
  let result = known.get(key);
  if (!result) {
    result = lookUpNow(place).then((x) => {
      if (x.failed) known.delete(key); // Ask again next time.
      return x.result;
    });
    known.set(key, result);
  }
  return result;
}
