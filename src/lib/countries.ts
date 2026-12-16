// The countries where EventFinder works. Shared by the build and by every page,
// so it stays small: the names of the regions that have no short code are in regions.ts.

/** To open or close a country, change this list. Nothing else. */
export const ACTIVE_COUNTRIES: readonly CountryCode[] = [
  'US', 'MX', 'CA', 'GT', 'SV', 'HN', 'NI', 'CR', 'PA', 'DO', 'CO', 'VE', 'EC', 'PE', 'BO', 'CL', 'AR', 'UY', 'PY', 'AU', 'NZ',
];

export interface Country {
  /** The language of its addresses and map. */
  language: 'en' | 'es';
  /** What its regions are called. */
  region: 'state' | 'province' | 'department' | 'region' | 'county' | 'state-territory' | 'province-territory' | 'nation';
  /** Null where people do not use postal codes. */
  postal: 'zip' | 'postal' | 'postcode' | null;
  /** The first one is the one of most people. */
  zones: readonly string[];
  /** South, west, north, east. */
  box: readonly [number, number, number, number];
  /** Start of the URL of its cities, when it is not the code. */
  path?: string;
  /** Regions known by a short code. */
  codes?: Readonly<Record<string, string>>;
}

const codes = (list: string) => Object.fromEntries(list.split('|').map((x) => x.split(':') as [string, string]));

const DATA = {
  // Its states are in places.ts. Puerto Rico is one of them.
  US: {
    language: 'en', region: 'state', postal: 'zip', box: [17, -180, 72, -64],
    zones: [
      'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage',
      'Pacific/Honolulu', 'America/Puerto_Rico',
    ],
  },
  MX: {
    language: 'es', region: 'state', postal: 'postal', box: [14.3, -118.6, 32.8, -86.6],
    // America/Denver is the clock of Ciudad Juárez, whose own zone is missing in browsers from before 2023.
    zones: [
      'America/Mexico_City', 'America/Tijuana', 'America/Hermosillo', 'America/Mazatlan', 'America/Denver', 'America/Matamoros',
      'America/Cancun',
    ],
    codes: codes(
      'AGS:Aguascalientes|BC:Baja California|BCS:Baja California Sur|CAMP:Campeche|CDMX:Ciudad de México|CHIH:Chihuahua|' +
        'CHIS:Chiapas|COAH:Coahuila|COL:Colima|DGO:Durango|GRO:Guerrero|GTO:Guanajuato|HGO:Hidalgo|JAL:Jalisco|' +
        'MEX:Estado de México|MICH:Michoacán|MOR:Morelos|NAY:Nayarit|NL:Nuevo León|OAX:Oaxaca|PUE:Puebla|QRO:Querétaro|' +
        'QROO:Quintana Roo|SIN:Sinaloa|SLP:San Luis Potosí|SON:Sonora|TAB:Tabasco|TAMPS:Tamaulipas|TLAX:Tlaxcala|' +
        'VER:Veracruz|YUC:Yucatán|ZAC:Zacatecas',
    ),
  },
  CA: {
    language: 'en', region: 'province-territory', postal: 'postal', box: [41.6, -141.1, 83.2, -52.5],
    zones: [
      'America/Toronto', 'America/Winnipeg', 'America/Regina', 'America/Edmonton', 'America/Vancouver', 'America/Whitehorse',
      'America/Inuvik', 'America/Cambridge_Bay', 'America/Rankin_Inlet', 'America/Atikokan', 'America/Halifax', 'America/St_Johns',
    ],
    codes: codes(
      'AB:Alberta|BC:British Columbia|MB:Manitoba|NB:New Brunswick|NL:Newfoundland and Labrador|NS:Nova Scotia|' +
        'NT:Northwest Territories|NU:Nunavut|ON:Ontario|PE:Prince Edward Island|QC:Quebec|SK:Saskatchewan|YT:Yukon',
    ),
  },
  GT: { language: 'es', region: 'department', postal: 'postal', zones: ['America/Guatemala'], box: [13.6, -92.4, 17.9, -88.1] },
  SV: { language: 'es', region: 'department', postal: 'postal', zones: ['America/El_Salvador'], box: [13, -90.2, 14.5, -87.6] },
  HN: { language: 'es', region: 'department', postal: 'postal', zones: ['America/Tegucigalpa'], box: [12.9, -89.4, 17.5, -83.1] },
  NI: { language: 'es', region: 'department', postal: 'postal', zones: ['America/Managua'], box: [10.6, -87.8, 15.1, -82.5] },
  CR: { language: 'es', region: 'province', postal: 'postal', zones: ['America/Costa_Rica'], box: [8, -86, 11.3, -82.5] },
  PA: { language: 'es', region: 'province', postal: null, zones: ['America/Panama'], box: [7.1, -83.1, 9.7, -77.1] },
  DO: { language: 'es', region: 'province', postal: 'postal', zones: ['America/Santo_Domingo'], box: [17.4, -72.1, 20, -68.2] },
  CO: {
    language: 'es', region: 'department', postal: 'postal', zones: ['America/Bogota'], box: [-4.3, -81.8, 13.5, -66.8],
    codes: { DC: 'Bogotá, D.C.' },
  },
  VE: { language: 'es', region: 'state', postal: 'postal', zones: ['America/Caracas'], box: [0.6, -73.5, 12.3, -59.7] },
  EC: {
    language: 'es', region: 'province', postal: 'postal', zones: ['America/Guayaquil', 'Pacific/Galapagos'], box: [-5.1, -92.1, 1.7, -75.1],
  },
  PE: { language: 'es', region: 'department', postal: 'postal', zones: ['America/Lima'], box: [-18.4, -81.4, 0, -68.6] },
  BO: { language: 'es', region: 'department', postal: null, zones: ['America/La_Paz'], box: [-23, -69.7, -9.6, -57.4] },
  CL: {
    language: 'es', region: 'region', postal: 'postal', zones: ['America/Santiago', 'America/Punta_Arenas', 'Pacific/Easter'],
    box: [-56, -109.6, -17.4, -66.3],
  },
  AR: {
    language: 'es', region: 'province', postal: 'postal', zones: ['America/Argentina/Buenos_Aires'], box: [-55.2, -73.7, -21.7, -53.6],
    codes: { CABA: 'Ciudad Autónoma de Buenos Aires' },
  },
  UY: { language: 'es', region: 'department', postal: 'postal', zones: ['America/Montevideo'], box: [-35.1, -58.5, -30, -53] },
  PY: { language: 'es', region: 'department', postal: 'postal', zones: ['America/Asuncion'], box: [-27.7, -62.7, -19.2, -54.2] },
  AU: {
    language: 'en', region: 'state-territory', postal: 'postcode', box: [-43.8, 112.8, -10, 159.2],
    zones: [
      'Australia/Sydney', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Perth', 'Australia/Eucla',
      'Australia/Lord_Howe',
    ],
    codes: codes(
      'ACT:Australian Capital Territory|NSW:New South Wales|NT:Northern Territory|QLD:Queensland|SA:South Australia|' +
        'TAS:Tasmania|VIC:Victoria|WA:Western Australia',
    ),
  },
  NZ: { language: 'en', region: 'region', postal: 'postcode', zones: ['Pacific/Auckland', 'Pacific/Chatham'], box: [-47.4, 166.3, -34, 178.7] },

  // Ready, but not active: ES, GB and IE wait for the review of European privacy rules.
  // "/es/" is the Spanish version of the site, so the cities of Spain need another path.
  ES: { language: 'es', region: 'province', postal: 'postal', zones: ['Europe/Madrid', 'Atlantic/Canary'], box: [27.6, -18.2, 43.9, 4.4], path: 'spain' },
  GB: { language: 'en', region: 'nation', postal: 'postcode', zones: ['Europe/London'], box: [49.8, -8.7, 60.9, 1.8] },
  IE: { language: 'en', region: 'county', postal: 'postal', zones: ['Europe/Dublin'], box: [51.4, -10.7, 55.5, -5.9] },
  CU: { language: 'es', region: 'province', postal: 'postal', zones: ['America/Havana'], box: [19.8, -85, 23.3, -74.1] },
} as const satisfies Record<string, Country>;

export type CountryCode = keyof typeof DATA;
export const COUNTRIES: Record<CountryCode, Country> = DATA;

export const isCountry = (code: string): code is CountryCode => Object.hasOwn(DATA, code);
export const isActive = (code: string): code is CountryCode => isCountry(code) && ACTIVE_COUNTRIES.includes(code);

/** Documents from before there were more countries have none: they are from the US. */
export const countryOf = (value: unknown): string => (typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : 'US');

const names = new Map<string, Intl.DisplayNames>();

/** Countries that English names with "the". */
const WITH_THE = ['US', 'GB', 'NL', 'DO', 'PH', 'AE', 'BS', 'GM', 'MV', 'CD', 'CF', 'KM', 'SB', 'MH', 'KY', 'FK', 'FO', 'MP', 'TC', 'VG', 'VI', 'CG'];

/** The name as it goes after "in": "in the United Kingdom". */
export const countryIn = (code: string, lang: string): string =>
  (lang === 'en' && WITH_THE.includes(code) ? 'the ' : '') + countryName(code, lang);

/** Dates and times are written the way of the country of the event, in the language of the page. */
export function localeOf(country: string, lang: string): string {
  if (lang === 'es') return isCountry(country) && COUNTRIES[country].language === 'es' ? `es-${country}` : 'es-US';
  return ['CA', 'AU', 'NZ', 'GB', 'IE'].includes(country) ? `en-${country}` : 'en-US';
}

/** "Mexico" or "México". Browsers have the names of all countries in all languages. */
export function countryName(code: string, locale: string): string {
  let found = names.get(locale);
  if (!found) names.set(locale, (found = new Intl.DisplayNames(locale, { type: 'region' })));
  return found.of(code) ?? code;
}

/** For the texts that say where EventFinder works. */
export const activeCountryNames = (lang: string): string =>
  ACTIVE_COUNTRIES.map((c) => countryName(c, lang)).sort((a, b) => a.localeCompare(b, lang)).join(', ');
