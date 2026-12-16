// What people look for, finer than the category enum of the Android app.
// Their names are in src/i18n. Each type is saved together with the closest category, which the app reads.
const TYPES = {
  'yard-sale': { category: 'OTHER' },
  'farmers-market': { category: 'FOOD' },
  community: { category: 'OTHER' },
  school: { category: 'EDUCATION' },
  church: { category: 'OTHER' },
  music: { category: 'MUSIC' },
  food: { category: 'FOOD' },
  sports: { category: 'SPORTS' },
  arts: { category: 'ART' },
  business: { category: 'BUSINESS' },
  festival: { category: 'ART' },
  other: { category: 'OTHER' },
} as const;

export type EventType = keyof typeof TYPES;
export const EVENT_TYPES: Record<EventType, { category: string }> = TYPES;

export const isEventType = (value: string): value is EventType => Object.hasOwn(TYPES, value);

/** For events that only have a category: old ones and those posted in the app. */
const FROM_CATEGORY: Record<string, EventType> = {
  MUSIC: 'music', FOOD: 'food', SPORTS: 'sports', ART: 'arts', BUSINESS: 'business', EDUCATION: 'school',
  NETWORKING: 'business',
};

export const typeFromCategory = (category: string): EventType =>
  Object.hasOwn(FROM_CATEGORY, category) ? FROM_CATEGORY[category] : 'other';
