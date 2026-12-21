// The calendar file of each event of the build: /event/<slug>/calendar.ics, a real file, which is what iPhones open best.
import type { APIRoute } from 'astro';
import { localPath, type Lang } from '../i18n/index.ts';
import { hasCalendar, icsOf } from './calendar.ts';
import { eventPages } from './event-pages.ts';
import { eventPath, type SiteEvent } from './events.ts';
import { BUILD_TIME } from './load-events.ts';
import { SITE_URL } from './site.ts';

export const calendarPaths = async (lang: Lang) =>
  (await eventPages(lang)).filter((page) => 'event' in page.props && hasCalendar(page.props.event, BUILD_TIME));

export const calendarFile =
  (lang: Lang): APIRoute =>
  ({ props }) => {
    const event = props.event as SiteEvent;
    return new Response(icsOf(event, SITE_URL + localPath(eventPath(event), lang), BUILD_TIME, lang), {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
    });
  };
