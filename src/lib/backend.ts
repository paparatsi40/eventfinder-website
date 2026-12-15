// Firebase in the browser. Firestore "lite" is plain REST: small, and it fails
// instead of waiting when there is no network.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, GeoPoint, getDoc, getDocs, getFirestore, query,
  updateDoc, where, type Query,
} from 'firebase/firestore/lite';
import { eventFields, newEventFields, type EventInput } from './event-input.ts';
import { parseEventData, type SiteEvent } from './events.ts';
import { firebaseConfig } from './firebase-config.ts';
import { locate } from './geocode.ts';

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

async function contentOf(input: EventInput, known: SiteEvent['coords']) {
  const at = known ?? (await locate(input.address, input.citySlug));
  return { ...eventFields(input, at), geoPoint: new GeoPoint(at.lat, at.lng) };
}

/** curatedUrl: leave it out for a user event; null or a URL makes a curated one. */
export async function createEvent(uid: string, input: EventInput, imageUrl: string, curatedUrl?: string | null) {
  const content = await contentOf(input, null);
  const added = await addDoc(events, { ...content, imageUrl, ...newEventFields(uid, Date.now(), curatedUrl) });
  return added.id;
}

export async function updateEvent(old: SiteEvent, input: EventInput, imageUrl: string) {
  const samePlace = old.address === input.address && old.citySlug === input.citySlug;
  await updateDoc(doc(events, old.id), { ...(await contentOf(input, samePlace ? old.coords : null)), imageUrl });
}

export const moderate = (id: string, change: { status?: SiteEvent['status']; reviewed?: boolean }) =>
  updateDoc(doc(events, id), change);
export const cancelEvent = (id: string) => updateDoc(doc(events, id), { status: 'cancelled' });
export const deleteEvent = (id: string) => deleteDoc(doc(events, id));

/** Uploads a JPEG under a random name, which is all the Storage rules accept. */
export async function uploadImage(image: Blob): Promise<string> {
  const { connectStorageEmulator, getDownloadURL, getStorage, ref, uploadBytes } = await import('firebase/storage');
  const storage = getStorage(app);
  if (EMULATORS) connectStorageEmulator(storage, '127.0.0.1', 9199);
  const target = ref(storage, `event_images/${crypto.randomUUID()}.jpg`);
  await uploadBytes(target, image, { contentType: 'image/jpeg' });
  return getDownloadURL(target);
}
