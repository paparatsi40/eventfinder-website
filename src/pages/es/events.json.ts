import type { APIRoute } from 'astro';
import '../../i18n/all.ts';
import { isUpcoming } from '../../lib/events.ts';
import { toFeed } from '../../lib/feed.ts';
import { BUILD_TIME, loadEvents } from '../../lib/load-events.ts';

export const GET: APIRoute = async () =>
  Response.json((await loadEvents()).filter((e) => isUpcoming(e, BUILD_TIME)).map((e) => toFeed(e, BUILD_TIME, 'es')));
