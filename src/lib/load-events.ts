// Build-time loader. Reads the public events collection over REST, without keys.
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import '../i18n/all.ts'; // Every page of the build reads events.
import { byDate, FIRESTORE_EVENTS, isVisible, parseEvent, type FirestoreDocument, type SiteEvent } from './events.ts';

interface Page {
  documents?: FirestoreDocument[];
  nextPageToken?: string;
}

async function getPage(url: string): Promise<Page> {
  let failure: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2 ** attempt * 1000));
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) return (await res.json()) as Page;
      failure = new Error(`Firestore answered ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (error) {
      failure = error;
    }
  }
  // Fail the build: the site already online is better than one without events.
  throw new Error('Could not read events from Firestore', { cause: failure });
}

async function load(): Promise<SiteEvent[]> {
  const docs: FirestoreDocument[] = [];
  const fixture = process.env.EVENTS_FIXTURE;
  if (fixture) {
    docs.push(...((JSON.parse(await readFile(fixture, 'utf8')) as Page).documents ?? []));
  } else {
    let token: string | undefined;
    do {
      const url = new URL(FIRESTORE_EVENTS);
      url.searchParams.set('pageSize', '300');
      if (token) url.searchParams.set('pageToken', token);
      const page = await getPage(url.href);
      docs.push(...(page.documents ?? []));
      token = page.nextPageToken;
    } while (token);
  }
  const events = docs.map(parseEvent).filter((e): e is SiteEvent => e !== null && isVisible(e));
  console.log(`[events] ${docs.length} documents read, ${events.length} shown`);
  return events.sort(byDate(BUILD_TIME));
}

let cache: Promise<SiteEvent[]> | undefined;
export const loadEvents = (): Promise<SiteEvent[]> => (cache ??= load());

export interface Picture {
  /** Width by height, so that the pages keep its place. */
  ratio: number;
  /** A copy, not too large. */
  jpeg: Buffer;
}

async function readPicture(url: string): Promise<Picture | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`The picture answered ${res.status}`);
    const { data, info } = await sharp(await res.arrayBuffer())
      .autoOrient()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { ratio: info.width / info.height, jpeg: data };
  } catch (error) {
    console.warn(`[events] picture not read: ${url}`, error);
    return null;
  }
}

const pictures = new Map<string, Promise<Picture | null>>();

/** Null when it cannot be read: the build goes on without it. */
export function loadPicture(url: string): Promise<Picture | null> {
  const found = pictures.get(url) ?? readPicture(url);
  pictures.set(url, found);
  return found;
}

/** One clock for the whole build, so every page agrees on what is past. */
export const BUILD_TIME = process.env.BUILD_TIME ? Date.parse(process.env.BUILD_TIME) : Date.now();
