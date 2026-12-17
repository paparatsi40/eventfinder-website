// The upcoming events as they are now, to bring the pages of the last build up to date.
//
// A query gives all the events of a page instead of only the ones changed since
// the build: the app does not save when an event changed, and a deleted event
// leaves no trace. It filters by "date", which both the app and the website always write, and
// another one finds the events of several days that began before, by "endDate".
import { byDate, FIRESTORE_EVENTS, isUpcoming, livePath, parseEvent, type FirestoreDocument, type SiteEvent } from './events.ts';
import { toFeed, type FeedEvent } from './feed.ts';

// Set only for local tests; Vite drops it from the real build.
const DOCUMENTS =
  import.meta.env?.PUBLIC_USE_EMULATORS === '1'
    ? 'http://127.0.0.1:8080/v1/projects/demo-eventfinder/databases/(default)/documents'
    : FIRESTORE_EVENTS.replace(/\/events$/, '');

/** "date" is the calendar day at UTC midnight: events of the last days may not have ended. */
const MARGIN = 3 * 86_400_000;

/**
 * The most documents that each question reads, and there are two in a visit. The home page
 * lists 24 events: this leaves room for those of the margin, hidden or cancelled.
 */
export const MAX_READ = 60;

/** Pages opened one after another share an answer this long. */
const KEEP_MS = 5 * 60_000;

export interface Live {
  events: SiteEvent[];
  /** There were more events than MAX_READ: nothing is known from this day ("date") on. */
  until: number | null;
}

/** Everything parseEvent reads. The design fields of the app stay out. */
const FIELDS = [
  'title', 'description', 'eventType', 'category', 'startAt', 'endAt', 'timezone', 'date', 'time', 'venueName', 'address',
  'city', 'citySlug', 'state', 'country', 'location', 'geoPoint', 'latitude', 'longitude', 'geoApproximate', 'price',
  'priceText', 'postalCode', 'imageUrl', 'externalUrl', 'status', 'source', 'reviewed', 'featuredUntil',
  'organizerId',
];

const filter = (fieldPath: string, op: string, value: object) => ({ fieldFilter: { field: { fieldPath }, op, value } });

/** Throws unless the whole answer arrived: a missing event would look like a deleted one. */
async function query(field: string, since: number, slugs?: object[]): Promise<FirestoreDocument[]> {
  const recent = filter(field, 'GREATER_THAN_OR_EQUAL', { integerValue: String(since) });
  const res = await fetch(`${DOCUMENTS}:runQuery`, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'events' }],
        select: { fields: FIELDS.map((fieldPath) => ({ fieldPath })) },
        where: slugs
          ? { compositeFilter: { op: 'AND', filters: [filter('citySlug', 'IN', { arrayValue: { values: slugs } }), recent] } }
          : recent,
        orderBy: [{ field: { fieldPath: field }, direction: 'ASCENDING' }],
        limit: MAX_READ,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Firestore answered ${res.status}`);
  const rows = (await res.json()) as { document?: FirestoreDocument; error?: unknown }[];
  if (!Array.isArray(rows) || rows.some((r) => r.error)) throw new Error('Firestore sent an incomplete answer');
  return rows.flatMap((r) => (r.document ? [r.document] : []));
}

async function ask(now: number, city: string | undefined): Promise<Live> {
  // Events from before cities had the state in their URL hold "el-centro" instead of "el-centro-ca".
  const slugs = city ? [city, ...(city.includes('/') ? [] : [city.replace(/-[a-z]{2}$/, '')])].map((stringValue) => ({ stringValue })) : undefined;
  // Few events last several days: all of them are asked for, also for a city, which would need an index.
  const [documents, long] = await Promise.all([query('date', now - MARGIN, slugs), query('endDate', now - MARGIN)]);
  const last = documents.at(-1)?.fields?.date;
  const known = new Set(documents.map((d) => d.name));
  return {
    events: [...documents, ...long.filter((d) => !known.has(d.name))].map(parseEvent).filter((e) => e !== null),
    // Without all the long ones, which may have begun any day, nothing is taken for deleted.
    until: long.length >= MAX_READ ? 0 : documents.length < MAX_READ ? null : Number(last?.integerValue ?? last?.doubleValue ?? 0),
  };
}

const keyOf = (city = '') => `live4:${city}`;

/** When somebody here last changed an event, with something that no other change has. All the tabs share it. */
const CHANGED = 'events-changed';
/** The pages of the website are built again within this time. */
const BUILD_MS = 2 * 3_600_000;
let lastHere = '';

/** It is different after each change of an event in this browser. Empty when there was none. */
export function changeMark(): string {
  try {
    return localStorage.getItem(CHANGED) ?? lastHere;
  } catch {
    return lastHere; // Without storage, only this page knows it.
  }
}

/** The pages may not have been built since that change: this visitor has to see it all the same. */
export const changedLately = (now: number): boolean => now - (parseInt(changeMark(), 10) || 0) < BUILD_MS;

/** When an event changed in another tab, or before coming back to this page. */
export function onChange(run: () => void): void {
  let seen = changeMark();
  const look = () => {
    if (changeMark() === seen) return;
    seen = changeMark();
    run();
  };
  addEventListener('storage', look);
  addEventListener('pageshow', look); // The browser kept the whole page, which did not hear anything meanwhile.
  document.addEventListener('visibilitychange', look);
}

function recall(now: number, mark: string, city?: string): Live | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keyOf(city)) ?? 'null') as (Live & { at: number; mark: string }) | null;
    return saved && saved.mark === mark && now - saved.at < KEEP_MS && now >= saved.at ? saved : null;
  } catch {
    return null; // Without storage, or with something else in it.
  }
}

/** After a change of this visitor: no tab uses the copy that it has, nor an answer asked for before. */
export function forgetLive(): void {
  lastHere = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    localStorage.setItem(CHANGED, lastHere);
  } catch {
    // Without storage, each page asks.
  }
}

/** Every upcoming event up to the limit, or those of a city. */
export async function loadUpcoming(now: number, city?: string): Promise<Live> {
  const mark = changeMark(); // Before asking: the answer may be older than a change.
  const all = recall(now, mark);
  let found = (city && all?.until === null ? all : null) ?? recall(now, mark, city);
  if (!found) {
    found = await ask(now, city);
    try {
      sessionStorage.setItem(keyOf(city), JSON.stringify({ ...found, at: now, mark }));
    } catch {
      // Without storage, every page asks.
    }
  }
  const events = found.events.filter((e) => isUpcoming(e, now) && (!city || e.citySlug === city)).sort(byDate(now));
  return { events, until: found.until };
}

/** One event as it is now. Null when it does not exist. */
export async function loadEvent(id: string): Promise<SiteEvent | null> {
  const res = await fetch(`${DOCUMENTS}/events/${id}`);
  if (!res.ok && res.status !== 404) throw new Error(`Firestore answered ${res.status}`);
  return res.ok ? parseEvent((await res.json()) as FirestoreDocument) : null;
}

/**
 * The live events, and the built ones of days that the live answer did not reach.
 * The ones that did not change since the build keep the link to their fixed page.
 */
export function mergeFeed(built: FeedEvent[], { events, until }: Live): FeedEvent[] {
  const known = new Map(built.map((e) => [e.id, e]));
  const live = events.map((event) => {
    const now = toFeed(event);
    const before = known.get(event.id);
    return before?.rev === now.rev ? before : { ...now, path: livePath(event.id) };
  });
  const ids = new Set(live.map((e) => e.id));
  return [...live, ...built.filter((e) => until !== null && e.day >= until && !ids.has(e.id))];
}
