// What people look for, finer than the category enum of the Android app.
// Each type is saved together with the closest category, which the app reads.
const TYPES = {
  'yard-sale': { name: 'Yard sale', category: 'OTHER' },
  'farmers-market': { name: 'Farmers market', category: 'FOOD' },
  community: { name: 'Community', category: 'OTHER' },
  school: { name: 'School', category: 'EDUCATION' },
  church: { name: 'Church', category: 'OTHER' },
  music: { name: 'Music', category: 'MUSIC' },
  food: { name: 'Food & drink', category: 'FOOD' },
  sports: { name: 'Sports', category: 'SPORTS' },
  arts: { name: 'Arts', category: 'ART' },
  business: { name: 'Business', category: 'BUSINESS' },
  festival: { name: 'Festival', category: 'ART' },
  other: { name: 'Other', category: 'OTHER' },
} as const;

export type EventType = keyof typeof TYPES;
export const EVENT_TYPES: Record<EventType, { name: string; category: string }> = TYPES;

export const isEventType = (value: string): value is EventType => Object.hasOwn(TYPES, value);

/** For events that only have a category: old ones and those posted in the app. */
const FROM_CATEGORY: Record<string, EventType> = {
  MUSIC: 'music', FOOD: 'food', SPORTS: 'sports', ART: 'arts', BUSINESS: 'business', EDUCATION: 'school',
  NETWORKING: 'business',
};

export const typeFromCategory = (category: string): EventType =>
  Object.hasOwn(FROM_CATEGORY, category) ? FROM_CATEGORY[category] : 'other';
