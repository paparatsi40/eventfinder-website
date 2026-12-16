// The time zone of a place. The table of the library is downloaded only to look one up.
import { COUNTRIES, type CountryCode } from './countries.ts';
import type { Coords } from './geocode.ts';
import { STATES } from './places.ts';

/**
 * Zones that show the same time. Near a border the table may
 * give the one of the other country, and some are too new for the browsers of some people.
 * A test compares them with the current rules. British Columbia, Alberta, the Northwest
 * Territories and Manitoba stopped changing their clocks in 2026, so they are in no group.
 */
export const SAME_CLOCK: readonly (readonly string[])[] = [
  ['America/Los_Angeles', 'America/Tijuana'],
  ['America/Denver', 'America/Boise', 'America/Ciudad_Juarez', 'America/Cambridge_Bay'],
  [
    'America/Phoenix', 'America/Hermosillo', 'America/Mazatlan', 'America/Creston', 'America/Whitehorse', 'America/Dawson',
    'America/Dawson_Creek', 'America/Fort_Nelson',
  ],
  [
    'America/Chicago', 'America/Matamoros', 'America/Ojinaga', 'America/Rankin_Inlet', 'America/Resolute',
    'America/Menominee', 'America/Indiana/Knox', 'America/Indiana/Tell_City', 'America/North_Dakota/Beulah',
    'America/North_Dakota/Center', 'America/North_Dakota/New_Salem',
  ],
  [
    'America/Mexico_City', 'America/Regina', 'America/Swift_Current', 'America/Merida', 'America/Monterrey', 'America/Chihuahua',
    'America/Bahia_Banderas', 'America/Guatemala', 'America/El_Salvador', 'America/Tegucigalpa', 'America/Managua',
    'America/Costa_Rica', 'America/Belize',
  ],
  [
    'America/New_York', 'America/Toronto', 'America/Detroit', 'America/Iqaluit', 'America/Kentucky/Louisville',
    'America/Kentucky/Monticello', 'America/Indiana/Indianapolis', 'America/Indiana/Marengo', 'America/Indiana/Petersburg',
    'America/Indiana/Vevay', 'America/Indiana/Vincennes', 'America/Indiana/Winamac',
  ],
  ['America/Cancun', 'America/Panama', 'America/Atikokan', 'America/Bogota', 'America/Guayaquil', 'America/Lima'],
  ['America/Halifax', 'America/Glace_Bay', 'America/Moncton', 'America/Goose_Bay'],
  ['America/Puerto_Rico', 'America/Blanc-Sablon', 'America/Santo_Domingo', 'America/Caracas', 'America/La_Paz'],
  ['America/Anchorage', 'America/Juneau', 'America/Sitka', 'America/Metlakatla', 'America/Yakutat', 'America/Nome'],
  ['America/Punta_Arenas', 'America/Coyhaique'],
  [
    'America/Argentina/Buenos_Aires', 'America/Argentina/Catamarca', 'America/Argentina/Cordoba', 'America/Argentina/Jujuy',
    'America/Argentina/La_Rioja', 'America/Argentina/Mendoza', 'America/Argentina/Rio_Gallegos', 'America/Argentina/Salta',
    'America/Argentina/San_Juan', 'America/Argentina/San_Luis', 'America/Argentina/Tucuman', 'America/Argentina/Ushuaia',
  ],
  ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Hobart'],
  ['Australia/Brisbane', 'Australia/Lindeman'],
  ['Australia/Adelaide', 'Australia/Broken_Hill'],
  ['Europe/Madrid', 'Africa/Ceuta'],
];

/** Parts of a state with the time of the next one: the Navajo Nation, and West Wendover. */
const EXCEPTIONS: Record<string, string> = { AZ: 'America/Denver', NV: 'America/Denver' };

/** The only zone of a state or a country. Null when there are several. */
export function onlyZone(country: CountryCode, region: string): string | null {
  const zones = country === 'US' ? (STATES[region]?.zones ?? []) : COUNTRIES[country].zones;
  return zones.length === 1 ? zones[0] : null;
}

/** The zone of a country for one that the table gives. */
export function zoneIn(country: CountryCode, region: string, found: string): string | null {
  const { zones } = COUNTRIES[country];
  const same = SAME_CLOCK.find((group) => group.includes(found)) ?? [];
  const zone = zones.includes(found) ? found : zones.find((z) => same.includes(z));
  const only = onlyZone(country, region);
  // Next to the border of a state with one zone, the state is more precise than the table.
  if (only && zone !== only && !(country === 'US' && zone && EXCEPTIONS[region] === zone)) return only;
  return zone ?? null;
}

/** Null when it cannot be known: then the person has to say it. */
export async function zoneAt(country: CountryCode, region: string, at: Coords | null): Promise<string | null> {
  if (!at) return onlyZone(country, region);
  if (COUNTRIES[country].zones.length === 1) return COUNTRIES[country].zones[0];
  try {
    const { default: lookUp } = await import('@photostructure/tz-lookup');
    return zoneIn(country, region, lookUp(at.lat, at.lng));
  } catch (error) {
    console.warn('The time zones did not load', error);
    return onlyZone(country, region);
  }
}

/** "Pacific Time (Los Angeles)" */
export function zoneLabel(zone: string, locale: string): string {
  const name = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'longGeneric' })
    .formatToParts(0).find((p) => p.type === 'timeZoneName')?.value ?? zone;
  const place = zone.split('/').pop()!.replaceAll('_', ' ');
  return name.includes(place) ? name : `${name} (${place})`;
}
