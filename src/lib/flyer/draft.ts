// The flyer that somebody left half done, kept in this browser: one for each event, and one
// without an event. The photo is apart, because it does not fit with the rest.
import { readFraming, type Framing } from './framing.ts';

export interface Draft {
  at: number;
  /** What was typed and chosen: the fields of both forms by their name. */
  details: Record<string, string>;
  choices: Record<string, string>;
  framing: { event: Framing | null; upload: Framing | null };
  /** "fill" or "fit", for the templates where the person chose one. */
  fits: Record<string, string>;
  /** There was a photo of the person, which may not have fit in the browser. */
  photo: boolean;
  /** The picture of the event is this flyer: it does not go inside itself. */
  isPicture?: boolean;
}

const KEEP_MS = 30 * 86_400_000;
const PREFIX = 'flyer:';
const PHOTOS = 'flyer-photos';
const keyOf = (event: string | null) => PREFIX + (event ?? '');
/** The flyer without an event, as the picture of the event that is about to be posted. */
const IMAGE = '/flyer-image';
const photoPath = (key: string) => `/flyer-photo/${encodeURIComponent(key.slice(PREFIX.length) || 'none')}`;

const texts = (value: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries((value ?? {}) as object).filter((x): x is [string, string] => typeof x[1] === 'string'));

function read(key: string, now: number): Draft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null;
    if (!saved || !(now - saved.at < KEEP_MS)) return null;
    return {
      at: saved.at, details: texts(saved.details), choices: texts(saved.choices), photo: saved.photo === true, isPicture: saved.isPicture === true, fits: texts(saved.fits),
      framing: { event: readFraming(saved.framing?.event), upload: readFraming(saved.framing?.upload) },
    };
  } catch {
    return null; // Without storage, or with something else in it.
  }
}

/** Also takes away the old drafts, of any event. */
export function readDraft(event: string | null, now = Date.now()): Draft | null {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX) && !read(key, now)) void dropKey(key);
  } catch {
    // Without storage there is nothing to take away.
  }
  return read(keyOf(event), now);
}

export function writeDraft(event: string | null, draft: Omit<Draft, 'at'>): void {
  try {
    localStorage.setItem(keyOf(event), JSON.stringify({ ...draft, at: Date.now() }));
  } catch {
    // Without storage, or without room in it, there is no draft.
  }
}

async function dropKey(key: string): Promise<void> {
  try {
    localStorage.removeItem(key);
    const cache = await caches.open(PHOTOS);
    await cache.delete(photoPath(key));
    if (key === keyOf(null)) await cache.delete(IMAGE);
  } catch {
    // Nothing was kept.
  }
}

export const dropDraft = (event: string | null): Promise<void> => dropKey(keyOf(event));

export async function keepPhoto(event: string | null, photo: Blob): Promise<void> {
  const path = photoPath(keyOf(event));
  try {
    const cache = await caches.open(PHOTOS);
    await cache.delete(path); // Never the one from before in the place of this one.
    await cache.put(path, new Response(photo));
  } catch {
    // It does not fit: the person is asked for it again.
  }
}

export async function findPhoto(event: string | null): Promise<ImageBitmap | null> {
  try {
    const answer = await (await caches.open(PHOTOS)).match(photoPath(keyOf(event)));
    return answer ? await createImageBitmap(await answer.blob()) : null;
  } catch {
    return null;
  }
}

/** Waits in this browser for the form to post an event. Without room for it, throws. */
export async function keepImage(image: Blob): Promise<void> {
  await (await caches.open(PHOTOS)).put(IMAGE, new Response(image));
}

export async function findImage(): Promise<File | null> {
  try {
    const answer = await (await caches.open(PHOTOS)).match(IMAGE);
    return answer ? new File([await answer.blob()], 'flyer.jpg', { type: 'image/jpeg' }) : null;
  } catch {
    return null;
  }
}

/** The flyer was posted: its draft goes to the event, with the same template, colors and photo. */
export async function giveDraft(event: string): Promise<void> {
  const draft = readDraft(null);
  if (!draft) return;
  writeDraft(event, { ...draft, details: {}, isPicture: true });
  try {
    const cache = await caches.open(PHOTOS);
    const photo = draft.photo && (await cache.match(photoPath(keyOf(null))));
    if (photo) await cache.put(photoPath(keyOf(event)), photo);
  } catch {
    // The person is asked for the photo again.
  }
  await dropDraft(null);
}
