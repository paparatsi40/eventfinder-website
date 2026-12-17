// The pages of the events of the build, and those of the addresses that lead to another event.
import { localPath, type Lang } from '../i18n/index.ts';
import { eventPath, eventSlug, livePath, type SiteEvent } from './events.ts';
import { loadEvents } from './load-events.ts';
import { MOVED, MOVED_SLUGS } from './moved.ts';

export type EventPage = { event: SiteEvent } | { to: string };

export async function eventPages(lang: Lang) {
  const events = await loadEvents();
  const known = new Map(events.map((e) => [e.id, e]));
  return [
    ...events.map((event) => ({ params: { slug: eventSlug(event) }, props: { event } as EventPage })),
    // When the other event has no page any more, the one that asks the database says it.
    ...MOVED_SLUGS.filter(({ id }) => !known.has(id)).map(({ id, slug }) => {
      const event = known.get(MOVED[id]);
      return { params: { slug }, props: { to: event ? localPath(eventPath(event), lang) : livePath(MOVED[id], lang) } as EventPage };
    }),
  ];
}
