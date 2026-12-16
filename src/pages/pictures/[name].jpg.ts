// Copies of the pictures of upcoming events, for the flyer maker; see src/lib/pictures.ts.
import type { APIRoute } from 'astro';
import { isUpcoming } from '../../lib/events.ts';
import { BUILD_TIME, loadEvents, loadPicture } from '../../lib/load-events.ts';
import { picturePath } from '../../lib/pictures.ts';

export async function getStaticPaths() {
  const urls = new Set((await loadEvents()).flatMap((e) => (e.imageUrl && isUpcoming(e, BUILD_TIME) ? [e.imageUrl] : [])));
  const pages = [];
  for (const url of urls) {
    if (await loadPicture(url)) pages.push({ params: { name: picturePath(url).match(/(\w+)\.jpg$/)![1] }, props: { url } });
  }
  return pages;
}

export const GET: APIRoute = async ({ props }) =>
  new Response(new Uint8Array((await loadPicture(props.url))!.jpeg), { headers: { 'Content-Type': 'image/jpeg' } });
