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
}

const imperialCounty = (slug: string, name: string): City => ({
  slug,
  name,
  state: 'CA',
  timezone: DEFAULT_TIMEZONE,
});

export const CITIES: readonly City[] = [
  imperialCounty('el-centro', 'El Centro'),
  imperialCounty('imperial', 'Imperial'),
  imperialCounty('calexico', 'Calexico'),
  imperialCounty('brawley', 'Brawley'),
  imperialCounty('holtville', 'Holtville'),
  imperialCounty('seeley', 'Seeley'),
];

export const findCity = (slug: string | null | undefined): City | undefined =>
  CITIES.find((c) => c.slug === slug);
