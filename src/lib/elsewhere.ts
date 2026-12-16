// Tells when a search names a city or a country where EventFinder is not available.
// The names come with the site, so that nobody else learns what people search for.
import { countryName, isActive } from './countries.ts';
import { slugBase } from './places.ts';

export interface Elsewhere {
  country: string;
  /** An active country has a city with the same name, such as London in Canada. */
  also: boolean;
}

/** /elsewhere.json: names by country. A star marks the ones with "also". */
export type Names = Record<string, string[]>;

/** Smaller ones are not what people mean by the name: there is also a Madrid in Colombia. */
const ALSO_SHARE = 0.045;

/** Other names of countries. */
const COUNTRY_NAMES: Record<string, string[]> = {
  GB: ['uk', 'great britain', 'gran bretana', 'england', 'inglaterra', 'scotland', 'escocia', 'wales', 'gales'],
  NL: ['holland', 'holanda'],
};

const plain = (text: string): string => slugBase(text).replaceAll('-', ' ');

/** For the build. "cities" is src/data/cities.json. */
export function elsewhereNames(cities: Record<string, string>): Names {
  const active = new Map<string, number>();
  const others = new Map<string, { country: string; people: number }>();
  for (const [country, list] of Object.entries(cities)) {
    for (const item of list.split('|')) {
      const [name, thousands] = item.split(':');
      const [key, people] = [plain(name), Number(thousands)];
      if (!key) continue;
      if (isActive(country) || country === 'PR') active.set(key, Math.max(active.get(key) ?? 0, people));
      else if ((others.get(key)?.people ?? -1) < people) others.set(key, { country, people });
    }
  }
  const names: Names = {};
  for (const [key, { country, people }] of others) {
    const here = active.get(key) ?? 0;
    if (here > people) continue;
    (names[country] ??= []).push(here > people * ALSO_SHARE ? `${key}*` : key);
  }
  for (const country of Object.keys(cities)) {
    if (isActive(country) || country === 'PR') continue;
    const own = ['en', 'es'].map((l) => plain(countryName(country, l)));
    names[country] = [...new Set([...own, ...(COUNTRY_NAMES[country] ?? []), ...(names[country] ?? []).sort()])];
  }
  return names;
}

export function findIn(names: Names, query: string): Elsewhere | null {
  // "Madrid", "Madrid, Spain" and "madrid españa".
  for (const [country, list] of Object.entries(names)) {
    const whole = plain(query);
    const land = list.slice(0, 2).find((n) => whole.endsWith(` ${n}`));
    const name = land ? whole.slice(0, -land.length - 1) : whole;
    if (list.includes(name)) return { country, also: false };
    if (list.includes(`${name}*`)) return { country, also: !land };
  }
  return null;
}

let loading: Promise<Names> | undefined;

/** Never fails: without the names, the search just finds nothing. */
export async function findElsewhere(query: string): Promise<Elsewhere | null> {
  loading ??= fetch('/elsewhere.json').then((res) => {
    if (!res.ok) throw new Error(`elsewhere.json answered ${res.status}`);
    return res.json() as Promise<Names>;
  });
  try {
    return findIn(await loading, query);
  } catch (error) {
    console.warn(error);
    loading = undefined;
    return null;
  }
}
