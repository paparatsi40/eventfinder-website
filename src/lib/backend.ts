// Firebase in the browser. Firestore "lite" is plain REST: small, and it fails
// instead of waiting when there is no network.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, getIdToken, signOut, type User } from 'firebase/auth';
import {
  documentId,
  addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, GeoPoint, getDoc, getDocs, getFirestore, query,
  deleteField, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Query,
} from 'firebase/firestore/lite';
import type { Counts, DayStats } from './stats.ts';
import { eventFields, newEventFields, REVIEWED_FIELDS, type EventInput } from './event-input.ts';
import { parseEventData, type SiteEvent } from './events.ts';
import { firebaseConfig } from './firebase-config.ts';
import type { Coords, Location } from './geocode.ts';
import { forgetLive } from './live.ts';
import { keepPicture } from './pictures.ts';
import { CAUSES, KEEP_DAYS, REASONS, type Cause, type Reason } from './reports.ts';

// Set only for local tests; Vite drops the branch from the real build.
const EMULATORS = import.meta.env.PUBLIC_USE_EMULATORS === '1';

const app = initializeApp(EMULATORS ? { ...firebaseConfig, projectId: 'demo-eventfinder' } : firebaseConfig);
export const auth = getAuth(app);
const db = getFirestore(app);
if (EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

const events = collection(db, 'events');

export interface OwnedEvent extends SiteEvent {
  organizerId: string;
  /** Hidden by the automatic check, until an admin decides. */
  underReview: boolean;
}

function parse(id: string, data: Record<string, unknown>): OwnedEvent | null {
  // An event without a title must still be listed, so that it can be deleted.
  const title = typeof data.title === 'string' && data.title.trim() ? data.title : '(untitled)';
  const event = parseEventData(id, { ...data, title });
  return event && { ...event, organizerId: String(data.organizerId ?? ''), underReview: data.status === 'hidden' && data.underReview === true };
}

async function list(source: Query): Promise<OwnedEvent[]> {
  const found = await getDocs(source);
  return found.docs.map((d) => parse(d.id, d.data())).filter((e): e is OwnedEvent => e !== null);
}

export const listAllEvents = () => list(events);
export const listEventsOf = (uid: string) => list(query(events, where('organizerId', '==', uid)));

export async function getEvent(id: string): Promise<OwnedEvent | null> {
  const found = await getDoc(doc(events, id));
  return found.exists() ? parse(found.id, found.data()) : null;
}

export async function isAdmin(uid: string): Promise<boolean> {
  return (await getDoc(doc(db, 'users', uid))).data()?.role === 'admin';
}

/** What was counted from a day on ("2026-12-01"), for an administrator. Cities are read only for days that have them. */
export async function loadStats(since: string): Promise<DayStats[]> {
  const days = await getDocs(query(collection(db, 'stats'), where(documentId(), '>=', since)));
  return Promise.all(
    days.docs.map(async (day) => {
      const counts = day.data() as Counts;
      const cities = counts.cityViews ? (await getDocs(collection(db, 'stats', day.id, 'cities'))).docs : [];
      return { day: day.id, counts, cities: Object.fromEntries(cities.map((c) => [c.id, Number(c.data().views) || 0])) };
    }),
  );
}

const contentOf = (input: EventInput, location: Location, imageUrl: string): Record<string, unknown> => ({
  ...eventFields(input, location),
  geoPoint: location.coords && new GeoPoint(location.coords.lat, location.coords.lng),
  imageUrl,
});

/** curatedUrl: leave it out for a user event; null or a URL makes a curated one. */
export async function createEvent(
  uid: string, input: EventInput, location: Location, imageUrl: string, curatedUrl?: string | null,
) {
  const added = await addDoc(events, {
    ...contentOf(input, location, imageUrl),
    ...newEventFields(uid, Date.now(), curatedUrl),
  });
  forgetLive();
  return added.id;
}

export async function updateEvent(id: string, input: EventInput, location: Location, imageUrl: string) {
  const target = doc(events, id);
  const old = (await getDoc(target)).data() ?? {};
  const content = contentOf(input, location, imageUrl);
  // Older events lack this field: an empty one is not a change that has to be reviewed.
  if (content.postalCode === '' && old.postalCode === undefined) delete content.postalCode;
  const same = (a: unknown, b: unknown) => (a instanceof GeoPoint && b instanceof GeoPoint ? a.isEqual(b) : a === b);
  // The rules demand it: a reviewed event that changes has to be reviewed again.
  const changed = REVIEWED_FIELDS.some((f) => !same(old[f], content[f]));
  await update(id, { ...content, ...(old.reviewed === true && changed && { reviewed: false }) });
}

async function update(id: string, change: Record<string, unknown>) {
  await updateDoc(doc(events, id), change);
  forgetLive();
}

/** An admin decided: the event is not waiting any more. */
export const moderate = (id: string, change: { status?: SiteEvent['status']; reviewed?: boolean }) =>
  update(id, { ...change, ...(change.status && { underReview: deleteField() }) });
/** Moves the pin of any event. Only for admins. */
export const movePin = (id: string, { lat, lng }: Coords) =>
  update(id, {
    geoPoint: new GeoPoint(lat, lng), latitude: lat, longitude: lng, geoApproximate: false,
  });
export const cancelEvent = (id: string) => update(id, { status: 'cancelled' });
/** Undoes it. The rules refuse it once the event is over, and together with any other change. */
export const restoreEvent = (id: string) => update(id, { status: 'published' });
export async function deleteEvent(id: string) {
  await deleteDoc(doc(events, id));
  forgetLive();
}

const blocked = collection(db, 'blocked_organizers');
/** The limit of a batch is 500. */
const BATCH = 400;

export interface Blocked {
  uid: string;
  at: number;
  /** Empty when the account has no profile: only the app makes one. */
  email: string;
}

export const isBlocked = async (uid: string): Promise<boolean> => (await getDoc(doc(blocked, uid))).exists();

/** Nobody sees their events any more, and they cannot post or edit. Can be repeated. Only for admins. */
export async function blockOrganizer(uid: string): Promise<void> {
  await setDoc(doc(blocked, uid), { blockedAt: serverTimestamp() }); // First, so that no new event appears meanwhile.
  const seen = (await listEventsOf(uid)).filter((e) => e.status !== 'hidden');
  for (let i = 0; i < seen.length; i += BATCH) {
    const batch = writeBatch(db);
    for (const e of seen.slice(i, i + BATCH)) batch.update(doc(events, e.id), { status: 'hidden' });
    await batch.commit();
  }
  forgetLive();
}

/** Their events stay hidden. Only for admins. */
export const unblockOrganizer = (uid: string) => deleteDoc(doc(blocked, uid));

/** The newest first. Only for admins. */
export async function listBlocked(): Promise<Blocked[]> {
  const found = await getDocs(blocked);
  const all = await Promise.all(found.docs.map(async (d) => ({
    uid: d.id, at: d.data().blockedAt?.toMillis?.() ?? 0, email: String((await getDoc(doc(db, 'users', d.id))).data()?.email ?? ''),
  })));
  return all.sort((a, b) => b.at - a.at);
}

const featuredLog = collection(db, 'featured_log');

/** An event that an admin featured. */
export interface Activation {
  eventId: string;
  at: number;
  until: number;
  /** For the reference of the payment. */
  note: string;
}

/** Features an event and writes it down, both or none. Only for admins. */
export async function featureEvent(id: string, until: number, note: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(events, id), { featuredUntil: until });
  batch.set(doc(featuredLog), { eventId: id, activatedAt: serverTimestamp(), until, note });
  await batch.commit();
  forgetLive();
}
export const unfeatureEvent = (id: string) => update(id, { featuredUntil: null });

/** The ones in force and those that ended since then, the newest first. Only for admins. */
export async function listActivations(since: number): Promise<Activation[]> {
  const found = await getDocs(query(featuredLog, where('until', '>', since)));
  return found.docs
    .map((d) => {
      const data = d.data();
      return { eventId: String(data.eventId), at: data.activatedAt?.toMillis?.() ?? 0, until: Number(data.until), note: String(data.note) };
    })
    .sort((a, b) => b.at - a.at);
}

const reports = collection(db, 'reports');

export interface Report {
  id: string;
  eventId: string;
  /** "auto" comes from the automatic check, and only from it. */
  reason: Reason | 'auto';
  /** Of "auto": see CAUSES. */
  causes: Cause[];
  /** Of "auto": the words that it found. */
  comment: string;
  at: number;
  resolved: boolean;
  /** Zero while it is open, and in those resolved before the date was kept. */
  resolvedAt: number;
}

/** Never says who sent it; the rules refuse anything else. */
export async function sendReport(eventId: string, reason: Reason, comment: string) {
  await addDoc(reports, { eventId, reason, comment, status: 'open', createdAt: serverTimestamp() });
}

/** The newest first. Only for admins. */
export async function listReports(status: 'open' | 'resolved'): Promise<Report[]> {
  const found = await getDocs(query(reports, where('status', '==', status)));
  return found.docs
    .map((d) => {
      const data = d.data();
      const reason = data.reason === 'auto' ? ('auto' as const) : (REASONS.find((r) => r === data.reason) ?? 'other');
      return {
        id: d.id, eventId: String(data.eventId), reason, causes: CAUSES.filter((c) => data.causes?.includes(c)), comment: String(data.comment),
        at: data.createdAt?.toMillis?.() ?? 0,
        resolved: status === 'resolved', resolvedAt: data.resolvedAt?.toMillis?.() ?? 0,
      };
    })
    .sort((a, b) => b.at - a.at);
}

/** Resolving one of the automatic check while the event is hidden means that it stays hidden. */
export async function resolveReport(r: Report, event: OwnedEvent | undefined): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(reports, r.id), { status: 'resolved', resolvedAt: serverTimestamp() });
  if (r.reason === 'auto' && event?.underReview) batch.update(doc(events, event.id), { underReview: deleteField() });
  await batch.commit();
}
export const reopenReport = (id: string) => updateDoc(doc(reports, id), { status: 'open', resolvedAt: deleteField() });
export const deleteReport = (id: string) => deleteDoc(doc(reports, id));

/** Only resolved reports have "resolvedAt", so this reads nothing but what it deletes. Only for admins. */
export async function deleteOldReports(): Promise<void> {
  const limit = Timestamp.fromMillis(Date.now() - KEEP_DAYS * 86_400_000);
  const old = await getDocs(query(reports, where('resolvedAt', '<', limit)));
  await Promise.all(old.docs.map((d) => deleteDoc(d.ref)));
}

/** Uploads a JPEG under a random name, which is all the Storage rules accept. */
export async function uploadImage(image: Blob): Promise<string> {
  const { connectStorageEmulator, getDownloadURL, getStorage, ref, uploadBytes } = await import('firebase/storage');
  const storage = getStorage(app);
  if (EMULATORS) connectStorageEmulator(storage, '127.0.0.1', 9199);
  const target = ref(storage, `event_images/${crypto.randomUUID()}.jpg`);
  await uploadBytes(target, image, { contentType: 'image/jpeg' });
  const url = await getDownloadURL(target);
  await keepPicture(url, image);
  return url;
}

const FUNCTIONS = EMULATORS
  ? 'http://127.0.0.1:5001/demo-eventfinder/us-central1'
  : 'https://us-central1-eventfinder-1e921.cloudfunctions.net';

/**
 * Deletes the account and what it left, and signs out. The person has to have just given the
 * password or used Google. Returns why it could not be done, or null when it is done.
 */
export async function deleteAccount(user: User): Promise<'recent-login' | 'admin' | 'failed' | null> {
  const token = await getIdToken(user, true); // The old one does not say that they signed in again.
  const res = await fetch(`${FUNCTIONS}/deleteAccount`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{"data":{}}',
  });
  if (!res.ok) {
    const reason = (await res.json().catch(() => null))?.error?.details?.reason;
    return reason === 'recent-login' || reason === 'admin' ? reason : 'failed';
  }
  forgetLive();
  await signOut(auth);
  return null;
}
