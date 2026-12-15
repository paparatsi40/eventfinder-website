export const SITE_URL = 'https://geteventfinder.com';
export const SITE_NAME = 'EventFinder';
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.carlitoswy.eventfinder';
export const SUPPORT_EMAIL = 'support@geteventfinder.com';
export const DEFAULT_TIMEZONE = 'America/Los_Angeles';

export interface City {
  slug: string;
  name: string;
  state: string;
  timezone: string;
  lat: number;
  lng: number;
}

const imperialCounty = (slug: string, name: string, lat: number, lng: number): City => ({
  slug,
  name,
  state: 'CA',
  timezone: DEFAULT_TIMEZONE,
  lat,
  lng,
});

// Centers from OpenStreetMap.
export const CITIES: readonly City[] = [
  imperialCounty('el-centro', 'El Centro', 32.792, -115.56305),
  imperialCounty('imperial', 'Imperial', 32.84755, -115.56944),
  imperialCounty('calexico', 'Calexico', 32.66667, -115.49867),
  imperialCounty('brawley', 'Brawley', 32.97866, -115.53027),
  imperialCounty('holtville', 'Holtville', 32.81392, -115.37811),
  imperialCounty('seeley', 'Seeley', 32.79448, -115.69044),
];

export const findCity = (slug: string | null | undefined): City | undefined =>
  CITIES.find((c) => c.slug === slug);
