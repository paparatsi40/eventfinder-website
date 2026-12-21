// How much the website is used: numbers that are added up, one document for each day (UTC) in
// "stats", and one for each city seen that day. Nothing about a person or a device is kept or sent.
// No DOM here: src/lib/count.ts does the counting, and the rules of Firestore accept only this.
import { deviceOf, inAppOf, type InApp } from './devices.ts';

/** The closed list of the rules (firestore.rules, statsFields). */
export const COUNTERS = [
  'visits', 'visitors', 'ios', 'android', 'desktop', 'installed', 'en', 'es', 'inApp', 'inFacebook', 'inInstagram', 'inTiktok',
  'inWhatsapp', 'cityViews', 'eventViews', 'near', 'installs', 'published', 'flyerDownloads', 'flyerShares', 'getApp',
  'installClicks', 'directions', 'website', 'calendar',
] as const;
export type Counter = (typeof COUNTERS)[number];
export const isCounter = (name: string): name is Counter => (COUNTERS as readonly string[]).includes(name);

/** The same as the rules. */
export const isCitySlug = (slug: string): boolean => slug.length <= 80 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);

/** The name of the document of a day: "2026-12-17", in UTC. */
export const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** The most documents that a visit writes. What does not fit is not counted. */
export const MAX_WRITES = 6;

export interface Browser {
  agent: string;
  touchPoints: number;
  /** "1" when the person asked not to be tracked. */
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
  /** A program drives the browser. */
  webdriver?: boolean;
}

/** Programs that read pages. Browsers start their name with "Mozilla". */
const ROBOTS = /^(?!Mozilla\/)|bot\b|crawl|spider|slurp|externalhit|headless|lighthouse|pagespeed|prerender|preview|scrap|monitor|python|curl|wget/i;

/** Nothing is counted for who asked not to be followed, nor for programs. */
export const mayCount = (b: Browser): boolean =>
  b.doNotTrack !== '1' && b.doNotTrack !== 'yes' && b.globalPrivacyControl !== true && b.webdriver !== true && !ROBOTS.test(b.agent);

const IN_APP: Record<InApp, Counter | null> = {
  facebook: 'inFacebook', instagram: 'inInstagram', tiktok: 'inTiktok', whatsapp: 'inWhatsapp', other: null,
};

/** What a visit adds when it starts. */
export function visitCounters(b: Browser, installed: boolean, lang: 'en' | 'es', newToday: boolean): Counter[] {
  const device = deviceOf(b.agent, b.touchPoints);
  const app = inAppOf(b.agent, installed);
  return [
    'visits',
    ...(newToday ? (['visitors'] as const) : []),
    device === 'apple' ? 'ios' : device,
    ...(installed ? (['installed'] as const) : []),
    lang,
    ...(app ? (['inApp'] as const) : []),
    ...(app && IN_APP[app] ? [IN_APP[app]] : []),
  ];
}

/** What waits to be sent. */
export interface Queue {
  counts: Partial<Record<Counter, number>>;
  cities: Record<string, number>;
}
export const emptyQueue = (): Queue => ({ counts: {}, cities: {} });
export const isEmpty = (q: Queue): boolean => Object.keys(q.counts).length + Object.keys(q.cities).length === 0;

/** Only what the rules would accept. */
export function readQueue(saved: string | null): Queue {
  const queue = emptyQueue();
  try {
    const { counts, cities } = JSON.parse(saved ?? '{}') as Partial<Queue>;
    const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
    for (const [name, n] of Object.entries(counts ?? {})) if (isCounter(name) && whole(n)) queue.counts[name] = n;
    for (const [slug, n] of Object.entries(cities ?? {})) if (isCitySlug(slug) && whole(n)) queue.cities[slug] = n;
  } catch {
    // Somebody else wrote there.
  }
  return queue;
}

export function add(queue: Queue, name: Counter, city?: string): Queue {
  const next: Queue = { counts: { ...queue.counts, [name]: (queue.counts[name] ?? 0) + 1 }, cities: { ...queue.cities } };
  if (city && isCitySlug(city)) next.cities[city] = (next.cities[city] ?? 0) + 1;
  return next;
}

export interface Batch {
  counters: Counter[];
  cities: string[];
  /** How many documents it writes. */
  writes: number;
  left: Queue;
}

/**
 * What goes in one sending: the rules let a counter go up by one at a time, so each one goes once and
 * the rest waits. "room" is how many documents can still be written.
 */
export function takeBatch(queue: Queue, room: number): Batch | null {
  const counters = room > 0 ? (Object.keys(queue.counts) as Counter[]) : [];
  const cities = Object.keys(queue.cities).slice(0, Math.max(0, room - (counters.length > 0 ? 1 : 0)));
  if (counters.length + cities.length === 0) return null;
  const less = <K extends string>(all: Partial<Record<K, number>>, taken: K[]) =>
    Object.fromEntries(Object.entries<number | undefined>(all).map(([k, n]) => [k, n! - (taken.includes(k as K) ? 1 : 0)]).filter(([, n]) => (n as number) > 0));
  return {
    counters,
    cities,
    writes: (counters.length > 0 ? 1 : 0) + cities.length,
    left: { counts: less(queue.counts, counters), cities: less(queue.cities, cities) },
  };
}

/** The request to Firestore: every counter goes up by one, and the document is made if it is not there. */
export function commitBody(database: string, day: string, batch: Pick<Batch, 'counters' | 'cities'>): object {
  const write = (path: string, fields: string[]) => ({
    update: { name: `${database}/documents/${path}`, fields: {} },
    updateMask: { fieldPaths: [] },
    updateTransforms: fields.map((fieldPath) => ({ fieldPath, increment: { integerValue: '1' } })),
  });
  return {
    writes: [
      ...(batch.counters.length > 0 ? [write(`stats/${day}`, batch.counters)] : []),
      ...batch.cities.map((slug) => write(`stats/${day}/cities/${slug}`, ['views'])),
    ],
  };
}

// ---------- for /admin/

export type Counts = Partial<Record<Counter, number>>;
export interface DayStats {
  day: string;
  counts: Counts;
  cities: Record<string, number>;
}

/** The last days, today first. Days without visits are there too. */
export function lastDays(days: DayStats[], now: number, n: number): DayStats[] {
  const found = new Map(days.map((d) => [d.day, d]));
  return Array.from({ length: n }, (_, i) => dayOf(now - i * 86_400_000)).map((day) => found.get(day) ?? { day, counts: {}, cities: {} });
}

export function sum(days: DayStats[]): Counts {
  const total: Counts = {};
  for (const d of days) for (const name of COUNTERS) if (d.counts[name]) total[name] = (total[name] ?? 0) + d.counts[name]!;
  return total;
}

/** The most seen first. */
export function topCities(days: DayStats[], most = 10): [string, number][] {
  const total = new Map<string, number>();
  for (const d of days) for (const [slug, n] of Object.entries(d.cities)) total.set(slug, (total.get(slug) ?? 0) + n);
  return [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, most);
}

/** Visitors, events published, flyers downloaded or shared, and installations. */
export const funnelOf = (c: Counts): number[] => [
  c.visitors ?? 0, c.published ?? 0, (c.flyerDownloads ?? 0) + (c.flyerShares ?? 0), c.installs ?? 0,
];

/** "3.2%" of the first step. */
export const share = (n: number, of: number): string => (of > 0 ? `${((100 * n) / of).toFixed(1)}%` : '');

/** A day in each row, and a city of a day in each row of the other file. Only numbers and names of cities. */
export const daysCsv = (days: DayStats[]): string =>
  [['day_utc', ...COUNTERS].join(','), ...days.map((d) => [d.day, ...COUNTERS.map((c) => d.counts[c] ?? 0)].join(','))].join('\r\n') + '\r\n';

export const citiesCsv = (days: DayStats[]): string =>
  ['day_utc,city,views', ...days.flatMap((d) => Object.entries(d.cities).sort().map(([slug, n]) => `${d.day},${slug},${n}`))].join('\r\n') + '\r\n';
