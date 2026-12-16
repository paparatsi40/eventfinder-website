// Firebase in the browser. Firestore "lite" is plain REST: small, and it fails
// instead of waiting when there is no network.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, GeoPoint, getDoc, getDocs, getFirestore, query,
  deleteField, serverTimestamp, Timestamp, updateDoc, where, writeBatch, type Query,
} from 'firebase/firestore/lite';
import { eventFields, newEventFields, REVIEWED_FIELDS, type EventInput } from './event-input.ts';
import { parseEventData, type SiteEvent } from './events.ts';
import { firebaseConfig } from './firebase-config.ts';
import type { Coords, Location } from './geocode.ts';
import { forgetLive } from './live.ts';
import { keepPicture } from './pictures.ts';
import { KEEP_DAYS, REASONS, type Reason } from './reports.ts';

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
}

function parse(id: string, data: Record<string, unknown>): OwnedEvent | null {
  // An event without a title must still be listed, so that it can be deleted.
  const title = typeof data.title === 'string' && data.title.trim() ? data.title : '(untitled)';
  const event = parseEventData(id, { ...data, title });
  return event && { ...event, organizerId: String(data.organizerId ?? '') };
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

export const moderate = (id: string, change: { status?: SiteEvent['status']; reviewed?: boolean }) =>
  update(id, change);
/** Moves the pin of any event. Only for admins. */
export const movePin = (id: string, { lat, lng }: Coords) =>
  update(id, {
    geoPoint: new GeoPoint(lat, lng), latitude: lat, longitude: lng, geoApproximate: false,
  });
export const cancelEvent = (id: string) => update(id, { status: 'cancelled' });
export async function deleteEvent(id: string) {
  await deleteDoc(doc(events, id));
  forgetLive();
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
  reason: Reason;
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
      const reason = REASONS.find((r) => r === data.reason) ?? 'other';
      return {
        id: d.id, eventId: String(data.eventId), reason, comment: String(data.comment),
        at: data.createdAt?.toMillis?.() ?? 0,
        resolved: status === 'resolved', resolvedAt: data.resolvedAt?.toMillis?.() ?? 0,
      };
    })
    .sort((a, b) => b.at - a.at);
}

export const resolveReport = (id: string) => updateDoc(doc(reports, id), { status: 'resolved', resolvedAt: serverTimestamp() });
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
