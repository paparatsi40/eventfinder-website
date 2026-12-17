// Every town of the countries where EventFinder works, with or without events. The lists come with
// the website (scripts/make-places.mjs), so that nobody else learns what a person writes or where
// they are. No DOM here.
import { ACTIVE_COUNTRIES, COUNTRIES, isActive, type CountryCode } from './countries.ts';
import { distanceKm, type Place } from './near.ts';
import { citySlugOf, slugBase, STATES } from './places.ts';

export interface Town {
  name: string;
  /** As events have it: "CA", "BC", "Alajuela". */
  state: string;
  country: string;
  lat: number;
  lng: number;
  /** "el-centro" */
  key: string;
}

/** Farther than this from any town, a person is not in it. */
const MAX_KM = 50;

/** A file of public/cities: the largest town first, "name;region;latitude;longitude" in hundredths. */
export function parseTowns(country: string, file: { regions: string[]; cities: string }): Town[] {
  return file.cities.split('|').map((item) => {
    const [name, region, lat, lng] = item.split(';');
    return { name, state: file.regions[Number(region)], country, lat: Number(lat) / 100, lng: Number(lng) / 100, key: slugBase(name) };
  });
}

const loading = new Map<string, Promise<Town[]>>();

export function loadTowns(country: string): Promise<Town[]> {
  let towns = loading.get(country);
  if (!towns) {
    towns = fetch(`/cities/${country.toLowerCase()}.json`).then(async (res) => {
      if (!res.ok) throw new Error(`The cities of ${country} answered ${res.status}`);
      return parseTowns(country, await res.json());
    });
    towns.catch(() => loading.delete(country)); // Try again next time.
    loading.set(country, towns);
  }
  return towns;
}

export const placeOfTown = ({ name, state, country, lat, lng }: Town, by: Place['by'] = 'city'): Place =>
  ({ lat, lng, name: `${name}, ${state}`, country, by });

/** "ca" and "california", to write either. */
function endingsOf(town: Town): string[] {
  const long = town.country === 'US' ? STATES[town.state]?.name : COUNTRIES[town.country as CountryCode]?.codes?.[town.state];
  return [town.state, long].filter((x) => x !== undefined).map((x) => `${town.key}-${slugBase(x)}`);
}

/** The towns with exactly this name, with or without its region. The largest first. */
export function townsNamed(towns: Town[], query: string): Town[] {
  const words = slugBase(query);
  if (!words) return [];
  return towns.filter((x) => x.key === words || (words.startsWith(`${x.key}-`) && endingsOf(x).includes(words)));
}

/** While somebody writes: the names that begin like this, and then those with a word that does. */
export function suggestTowns(towns: Town[], text: string, max = 6): Town[] {
  const words = slugBase(text);
  if (!words) return [];
  const exact = townsNamed(towns, text);
  const starts: Town[] = [];
  const inside: Town[] = [];
  for (const x of towns) {
    if (exact.includes(x)) continue;
    if (x.key.startsWith(words) || (words.startsWith(`${x.key}-`) && endingsOf(x).some((end) => end.startsWith(words)))) starts.push(x);
    else if (x.key.includes(`-${words}`)) inside.push(x);
    if (exact.length + starts.length >= max) break;
  }
  return [...exact, ...starts, ...inside].slice(0, max);
}

/** The countries where this point may be. Their boxes overlap near the borders. */
export const countriesAt = ({ lat, lng }: { lat: number; lng: number }): CountryCode[] =>
  ACTIVE_COUNTRIES.filter((c) => {
    const [south, west, north, east] = COUNTRIES[c].box;
    if (lat < south || lat > north || lng < west || lng > east) return false;
    // The box of the US reaches Hawaii and Puerto Rico, and so all of Mexico.
    return c !== 'US' || lat > 24.3 || lng < -150 || lng > -68;
  });

export function closestTown(at: { lat: number; lng: number }, towns: Town[]): Town | null {
  let best: Town | null = null;
  let least = MAX_KM;
  for (const x of towns) {
    if (Math.abs(x.lat - at.lat) > 0.5) continue;
    const km = distanceKm(at, x);
    if (km < least) [best, least] = [x, km];
  }
  return best;
}

/** The town where a person is. The position does not leave the browser: only the lists are asked for. */
export const townAt = async (at: { lat: number; lng: number }): Promise<Town | null> =>
  closestTown(at, (await Promise.all(countriesAt(at).map(loadTowns))).flat());

/**
 * The town that a search names: in the country of the person first. "everywhere" also asks for the
 * lists of the other countries, the long ones at the end.
 */
export async function findTown(query: string, country: string, everywhere: boolean): Promise<Town | null> {
  const long = ['US', 'MX'];
  const others = ACTIVE_COUNTRIES.filter((c) => c !== country);
  const rounds: string[][] = [isActive(country) ? [country] : []];
  if (everywhere) rounds.push(others.filter((c) => !long.includes(c)), others.filter((c) => long.includes(c)));
  for (const round of rounds) {
    const lists = await Promise.all(round.map((c) => loadTowns(c).catch(() => [])));
    const [found] = lists.flatMap((towns) => townsNamed(towns, query).slice(0, 1));
    if (found) return found;
  }
  return null;
}

/** "El Centro, CA" in its two parts. */
export function partsOf(place: Pick<Place, 'name'>): { city: string; state: string } {
  const at = place.name.lastIndexOf(', ');
  return at < 0 ? { city: place.name, state: '' } : { city: place.name.slice(0, at), state: place.name.slice(at + 2) };
}

/** The citySlug that the events of this city have. */
export function slugOfPlace(place: Pick<Place, 'name' | 'country'>): string {
  const { city, state } = partsOf(place);
  return citySlugOf(city, state, place.country);
}

/** The country to start with: the one of the last choice, or the one of the browser. */
export function likelyCountry(chosen: (string | null | undefined)[], languages: readonly string[]): CountryCode {
  for (const code of [...chosen, ...languages.map((l) => l.split('-').find((x) => /^[A-Z]{2}$/.test(x)))]) if (code && isActive(code)) return code;
  return 'US';
}
