// The upcoming events as they are now, to bring the pages of the last build up to date.
//
// One query gives them all instead of only the ones changed since the build: the
// app does not save when an event changed, and a deleted event leaves no trace.
// It filters by "date", which both the app and the website always write.
import { byStart, FIRESTORE_EVENTS, isUpcoming, parseEvent, type FirestoreDocument, type SiteEvent } from './events.ts';
import { toFeed, type FeedEvent } from './feed.ts';

// Set only for local tests; Vite drops it from the real build.
const DOCUMENTS =
  import.meta.env?.PUBLIC_USE_EMULATORS === '1'
    ? 'http://127.0.0.1:8080/v1/projects/demo-eventfinder/databases/(default)/documents'
    : FIRESTORE_EVENTS.replace(/\/events$/, '');

/** "date" is the calendar day at UTC midnight: events of the last days may not have ended. */
const MARGIN = 3 * 86_400_000;

/** Everything parseEvent reads. The design fields of the app stay out. */
const FIELDS = [
  'title', 'description', 'eventType', 'category', 'startAt', 'endAt', 'timezone', 'date', 'time', 'venueName', 'address',
  'city', 'citySlug', 'state', 'country', 'location', 'geoPoint', 'latitude', 'longitude', 'geoApproximate', 'price',
  'imageUrl', 'externalUrl', 'status', 'source', 'reviewed',
];

/** Throws unless the whole answer arrived: a missing event would look like a deleted one. */
export async function loadUpcoming(now: number): Promise<SiteEvent[]> {
  const res = await fetch(`${DOCUMENTS}:runQuery`, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'events' }],
        select: { fields: FIELDS.map((fieldPath) => ({ fieldPath })) },
        where: {
          fieldFilter: {
            field: { fieldPath: 'date' },
            op: 'GREATER_THAN_OR_EQUAL',
            value: { integerValue: String(now - MARGIN) },
          },
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Firestore answered ${res.status}`);
  const rows = (await res.json()) as { document?: FirestoreDocument; error?: unknown }[];
  if (!Array.isArray(rows) || rows.some((r) => r.error)) throw new Error('Firestore sent an incomplete answer');
  return rows
    .flatMap((r) => (r.document ? [parseEvent(r.document)] : []))
    .filter((e): e is SiteEvent => e !== null && isUpcoming(e, now))
    .sort(byStart);
}

/** The page that loads an event live: the fixed one is missing or out of date. */
export const livePath = (id: string): string => `/e/?id=${id}`;

/** Browsers may put other kinds of space inside times. */
const content = ({ path, ...rest }: FeedEvent) => JSON.stringify(rest).replace(/\s+/g, ' ');

/** The live events; the ones that did not change since the build keep the link to their fixed page. */
export function mergeFeed(built: FeedEvent[], live: SiteEvent[]): FeedEvent[] {
  const known = new Map(built.map((e) => [e.id, e]));
  return live.map((event) => {
    const now = toFeed(event);
    const before = known.get(event.id);
    return before && content(before) === content(now) ? before : { ...now, path: livePath(event.id) };
  });
}
