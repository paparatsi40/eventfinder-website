// Cities, states and time zones. Shared by the build and the browser.
import { COUNTRIES, countryName, isCountry } from './countries.ts';

export const DEFAULT_TIMEZONE = 'America/Los_Angeles';

export const TIMEZONES: Record<string, string> = {
  'America/New_York': 'Eastern',
  'America/Chicago': 'Central',
  'America/Denver': 'Mountain',
  'America/Phoenix': 'Arizona',
  'America/Los_Angeles': 'Pacific',
  'America/Anchorage': 'Alaska',
  'Pacific/Honolulu': 'Hawaii',
  'America/Puerto_Rico': 'Puerto Rico',
};

const [E, C, M, P] = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'];

/** Name and time zones of each state. More than one zone: the organizer chooses. */
export const STATES: Record<string, { name: string; zones: string[] }> = Object.fromEntries(
  (
    [
      ['AL', 'Alabama', C], ['AK', 'Alaska', 'America/Anchorage'], ['AZ', 'Arizona', 'America/Phoenix'],
      ['AR', 'Arkansas', C], ['CA', 'California', P], ['CO', 'Colorado', M], ['CT', 'Connecticut', E],
      ['DE', 'Delaware', E], ['DC', 'District of Columbia', E], ['FL', 'Florida', E, C], ['GA', 'Georgia', E],
      ['HI', 'Hawaii', 'Pacific/Honolulu'], ['ID', 'Idaho', M, P], ['IL', 'Illinois', C], ['IN', 'Indiana', E, C],
      ['IA', 'Iowa', C], ['KS', 'Kansas', C, M], ['KY', 'Kentucky', E, C], ['LA', 'Louisiana', C],
      ['ME', 'Maine', E], ['MD', 'Maryland', E], ['MA', 'Massachusetts', E], ['MI', 'Michigan', E, C],
      ['MN', 'Minnesota', C], ['MS', 'Mississippi', C], ['MO', 'Missouri', C], ['MT', 'Montana', M],
      ['NE', 'Nebraska', C, M], ['NV', 'Nevada', P], ['NH', 'New Hampshire', E], ['NJ', 'New Jersey', E],
      ['NM', 'New Mexico', M], ['NY', 'New York', E], ['NC', 'North Carolina', E], ['ND', 'North Dakota', C, M],
      ['OH', 'Ohio', E], ['OK', 'Oklahoma', C], ['OR', 'Oregon', P, M], ['PA', 'Pennsylvania', E],
      ['PR', 'Puerto Rico', 'America/Puerto_Rico'], ['RI', 'Rhode Island', E], ['SC', 'South Carolina', E],
      ['SD', 'South Dakota', C, M], ['TN', 'Tennessee', C, E], ['TX', 'Texas', C, M], ['UT', 'Utah', M],
      ['VT', 'Vermont', E], ['VA', 'Virginia', E], ['WA', 'Washington', P], ['WV', 'West Virginia', E],
      ['WI', 'Wisconsin', C], ['WY', 'Wyoming', M],
    ] as string[][]
  ).map(([code, name, ...zones]) => [code, { name, zones }]),
);

/** Lowercase, without accents or punctuation, words joined with hyphens. */
export const slugBase = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** "ca", "Calif" or "California" to "CA". Null when it is not a US state. */
export function stateCode(text: string): string | null {
  const key = slugBase(text);
  const found = Object.entries(STATES).find(
    ([code, { name }]) => code.toLowerCase() === key || slugBase(name) === key,
  );
  return found?.[0] ?? (key === 'calif' ? 'CA' : null);
}

/**
 * "el-centro-ca" in the US, "mx/mexicali-bc" elsewhere; empty when a part is unusable. It is
 * also the path of the page of the city. No slug of the US has a slash, so that two
 * countries never share one, and the region tells apart two cities with the same name.
 */
export function citySlugOf(city: string, state: string, country = 'US'): string {
  const base = slugBase(city);
  if (country === 'US') {
    const code = stateCode(state);
    return base && code ? `${base}-${code.toLowerCase()}` : '';
  }
  const region = slugBase(state);
  return isCountry(country) && base && region ? `${COUNTRIES[country].path ?? country.toLowerCase()}/${base}-${region}` : '';
}

/** Single spaces, and capitals when the name was typed all in lower or upper case. */
export function cleanCity(text: string): string {
  const city = text.trim().replace(/\s+/g, ' ');
  if (city !== city.toLowerCase() && city !== city.toUpperCase()) return city;
  return city.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (x) => x.toUpperCase());
}

/**
 * The six cities of the pilot, whose pages had no state in the URL. Their old
 * URLs redirect; their centers (OpenStreetMap) are used when geocoding is down.
 */
export const PILOT_CITIES = [
  { oldSlug: 'el-centro', name: 'El Centro', lat: 32.792, lng: -115.56305 },
  { oldSlug: 'imperial', name: 'Imperial', lat: 32.84755, lng: -115.56944 },
  { oldSlug: 'calexico', name: 'Calexico', lat: 32.66667, lng: -115.49867 },
  { oldSlug: 'brawley', name: 'Brawley', lat: 32.97866, lng: -115.53027 },
  { oldSlug: 'holtville', name: 'Holtville', lat: 32.81392, lng: -115.37811 },
  { oldSlug: 'seeley', name: 'Seeley', lat: 32.79448, lng: -115.69044 },
] as const;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Postal codes as people write them. What is not here has 4 to 7 digits. */
const ZIPS: Record<string, string> = { US: '(\\d{5})(?:-\\d{4})?', CA: '([A-Z]\\d[A-Z]\\s?\\d[A-Z]\\d)' };

/**
 * Takes the country, city, state and postal code off the end of an address, because
 * people write them there even with fields of their own. Another city stays.
 */
export function splitAddress(address: string, city: string, state: string, country = 'US'): { street: string; postalCode: string } {
  const land = country === 'US' ? ['USA', 'U.S.A.', 'United States'] : ['en', 'es'].map((l) => countryName(country, l));
  const text = address.trim().replace(new RegExp(`[\\s,]+(?:${land.map(escapeRegExp).join('|')})$`, 'i'), '');
  const zip = ZIPS[country] ?? '(\\d{4,7})';
  const name = city.trim().split(/\s+/).map(escapeRegExp).join('\\s+');
  const regionName = country === 'US' ? STATES[state]?.name : isCountry(country) ? COUNTRIES[country].codes?.[state] : '';
  const region = `(?:${[state, regionName].filter(Boolean).map((s) => escapeRegExp(s!)).join('|')})`;
  const endings = [
    ...(name && state ? [`[\\s,]+${name}[\\s,]+${region}\\.?(?:[\\s,]+${zip})?`] : []),
    ...(name ? [`\\s*,\\s*${name}(?:[\\s,]+${zip})?`] : []),
    ...(state ? [`[\\s,]+${region}[\\s,]+${zip}`] : []),
    // "Av. Corrientes, 1234" ends with the number of the house.
    ...(ZIPS[country] ? [`\\s*,\\s*${zip}`] : []),
  ];
  for (const ending of endings) {
    const found = text.match(new RegExp(`^(.+?)${ending}$`, 'i'));
    if (found) return { street: found[1], postalCode: found[2] ?? '' };
  }
  return { street: text, postalCode: '' };
}
