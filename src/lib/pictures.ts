// Pictures of events that a canvas may use. Firebase Storage does not let other
// sites read its files (it shows them, but a flyer with one could not be saved),
// so they come from this browser, if it uploaded them, or from the copies that
// each build makes (src/pages/pictures).

const KEPT = 'pictures';

/** A name for each URL: a new picture of the same event has another one. */
export function picturePath(url: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return `/pictures/${[a, b].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('')}.jpg`;
}

/** Keeps a picture that was just uploaded, until a build has its copy. */
export async function keepPicture(url: string, picture: Blob): Promise<void> {
  try {
    await (await caches.open(KEPT)).put(picturePath(url), new Response(picture));
  } catch {
    // Without storage, the flyer maker asks for the file.
  }
}

/** Null when no source lets a canvas use it. */
export async function findPicture(url: string): Promise<ImageBitmap | null> {
  const path = picturePath(url);
  const sources = [
    async () => ('caches' in window ? caches.match(path) : undefined),
    async () => fetch(path),
    // Works if the bucket allows this site one day.
    async () => fetch(url, { referrerPolicy: 'no-referrer' }),
  ];
  for (const source of sources) {
    try {
      const answer = await source();
      if (answer?.ok) return await createImageBitmap(await answer.blob());
    } catch {
      // The next one.
    }
  }
  return null;
}
