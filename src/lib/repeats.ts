// The same event on several dates. Each date is its own document and its own page; the lists
// show one card with the next date and how many more there are. No DOM here.
import { t, type Lang } from '../i18n/index.ts';
import { lookOf, type SiteEvent } from './events.ts';

interface Repeatable {
  /** The same for the dates of one event: seriesOf in events.ts. */
  series: string | null;
  featuredUntil: number | null;
}

export interface Dates<T> {
  /** The next date. */
  event: T;
  /** The other ones, in the order given. */
  others: T[];
}

/** One entry for each event, where its first date was. A featured date is always on its own. */
export function groupDates<T extends Repeatable>(events: T[], now: number): Dates<T>[] {
  const known = new Map<string, Dates<T>>();
  const groups: Dates<T>[] = [];
  for (const event of events) {
    const series = (event.featuredUntil ?? 0) > now ? null : event.series;
    const group = series && known.get(series);
    if (group) {
      group.others.push(event);
      continue;
    }
    const fresh = { event, others: [] };
    groups.push(fresh);
    if (series) known.set(series, fresh);
  }
  return groups;
}

/** "+3 more dates". Empty without any. */
export const moreDates = (n: number, lang?: Lang): string =>
  n === 0 ? '' : t(n === 1 ? 'site.oneMoreDate' : 'site.moreDates', { n }, lang);

/** The other dates of an event, among the upcoming ones. */
export const otherDates = (e: SiteEvent, upcoming: SiteEvent[]): SiteEvent[] =>
  e.series === null ? [] : upcoming.filter((x) => x.series === e.series && x.id !== e.id);

/** What a card shows, as a mark to compare. */
export const cardLook = (e: SiteEvent, more: number): string => `${lookOf(e)}+${more}`;

/** The days ("date") of a card, as its element keeps them: "id:day id:day", the next one first. */
export const datesMark = ({ event, others }: Dates<SiteEvent>): string =>
  [event, ...others].map((e) => `${e.id}:${e.legacyDate ?? 0}`).join(' ');
export const readDates = (mark = ''): { id: string; day: number }[] =>
  mark.split(' ').filter(Boolean).map((x) => ({ id: x.slice(0, x.lastIndexOf(':')), day: Number(x.slice(x.lastIndexOf(':') + 1)) }));
