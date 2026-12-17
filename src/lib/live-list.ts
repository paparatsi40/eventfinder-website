// Puts the live events into the list of the HTML without moving what is on screen.
import { fillCover } from './cover-slot.ts';
import { countryName } from './countries.ts';
import { countText, localPath, pageLang, t } from '../i18n/index.ts';
import { formatCity, isThisWeekend, livePath, type SiteEvent } from './events.ts';
import { toFeed, type FeedEvent } from './feed.ts';
import { featuredLabel, isFeatured, lift } from './featured.ts';
import type { Live } from './live.ts';
import { centerOf } from './near.ts';
import { cardLook, datesMark, groupDates, moreDates, readDates, type Dates } from './repeats.ts';
import { el, node } from './ui.ts';

/** The same card as src/components/EventList.astro. */
export function card(e: FeedEvent): HTMLLIElement {
  const type = t(`type.${e.type}`);
  const body = node('div', '', { className: 'body' });
  const title = node('h3');
  title.append(node('a', e.title, { href: e.path }));
  const tags = node('p', '', { className: 'tags' });
  if (e.price) tags.append(node('span', e.price, { className: 'tag solid' }), ' ');
  tags.append(node('span', type, { className: 'tag' }));
  if ((e.featuredUntil ?? 0) > Date.now()) body.append(featuredLabel(e.featuredUntil!));
  body.append(node('p', e.short, { className: 'when' }));
  if (e.more) body.append(node('p', e.more, { className: 'dates' }));
  body.append(title, node('p', e.where));
  if (e.distance) body.append(node('p', e.distance, { className: 'distance' }));
  body.append(tags);
  const article = node('article', '', { className: 'event-card' });
  const cover = e.image ? null : node('div', '', { className: 'cover', ariaHidden: 'true' });
  if (cover) void fillCover(cover, e);
  article.append(
    cover ?? node('img', '', { referrerPolicy: 'no-referrer', loading: 'lazy', alt: '', width: 640, height: 360, src: e.image! }),
    body,
  );
  const item = node('li');
  item.dataset.id = e.id;
  item.append(article);
  return item;
}

const itemsOf = (list: HTMLElement) => [...list.children] as HTMLElement[];

/** Makes these the children, without touching the ones already in place. */
function place(list: HTMLElement, items: HTMLElement[]): void {
  const keep = new Set(items);
  for (const item of itemsOf(list)) if (!keep.has(item)) item.remove();
  items.forEach((item, i) => {
    if (list.children[i] !== item) list.insertBefore(item, list.children[i] ?? null);
  });
}

const onScreen = (r: DOMRect) => r.height > 0 && r.bottom > 0 && r.top < innerHeight;

/** Notes where everything is; the result tells whether anything moved on, into or out of the screen. */
function watchScreen(): () => boolean {
  const watched = document.querySelectorAll<HTMLElement>(
    '.tools > *, #browse h2, #browse li, #no-results, #map, #browse ~ *, #cities li, #cities h3, .band, .site-footer',
  );
  const before = [...watched].flatMap((item) => {
    const r = item.getBoundingClientRect();
    return r.height > 0 ? [{ item, id: item.dataset.id, top: r.top, left: r.left, seen: onScreen(r) }] : [];
  });
  return () =>
    before.some(({ item, id, top, left, seen }) => {
      // A changed card is a new element in the place of the old one.
      const now = item.isConnected ? item : id && document.querySelector<HTMLElement>(`#static-list [data-id="${id}"]`);
      if (!now) return false; // Removed, and everything else is checked on its own.
      const r = now.getBoundingClientRect();
      if (r.height === 0) return false; // Hidden: the same.
      return (seen || onScreen(r)) && (Math.abs(r.top - top) > 1 || Math.abs(r.left - left) > 1);
    });
}

/** For "near", when somebody chooses this city. */
function setCenter(item: HTMLElement, events: SiteEvent[]): void {
  const center = centerOf(events.map((e) => toFeed(e)));
  if (center) item.dataset.at = `${center.lat},${center.lng}`;
}

/** With "still", a city is added or removed only if nothing on screen moves. */
export function updateCities({ events, until }: Live, still: boolean): void {
  const section = document.getElementById('cities');
  const all = section?.querySelector<HTMLElement>('.countries');
  if (!section || !all) return;
  const groups = new Map<string, SiteEvent[]>();
  for (const e of events) {
    if (e.citySlug) groups.set(e.citySlug, [...(groups.get(e.citySlug) ?? []), e]);
  }
  const countriesNow = () => itemsOf(all).map((box) => ({ box, title: box.querySelector('h3')!, list: box.querySelector('ul')! }));
  const before = countriesNow().map((x) => ({ ...x, hidden: x.title.hidden, items: itemsOf(x.list) }));
  const moved = watchScreen();
  for (const item of before.flatMap((x) => x.items)) {
    // Without all the events there is nothing to count, only new cities to add.
    if (until === null) {
      const count = groups.get(item.dataset.city!)?.length ?? 0;
      item.querySelector('span')!.textContent = countText(count);
      if (count === 0) item.remove();
    }
    groups.delete(item.dataset.city!);
  }
  for (const [slug, [first, ...rest]] of groups) {
    // Its page does not exist until the next build.
    const link = node('a', formatCity(first, pageLang(), false), { href: localPath(`/?q=${encodeURIComponent(formatCity(first))}`) });
    link.append(node('span', countText(rest.length + 1)));
    const item = node('li');
    item.dataset.city = slug;
    setCenter(item, [first, ...rest]);
    item.append(link);
    let box = itemsOf(all).find((x) => x.dataset.country === first.country);
    if (!box) {
      box = node('div');
      box.dataset.country = first.country;
      box.append(node('h3', countryName(first.country, pageLang())), node('ul', '', { className: 'cities' }));
      all.append(box);
    }
    box.querySelector('ul')!.append(item);
  }
  for (const { box, list } of countriesNow()) if (list.children.length === 0) box.remove();
  const left = countriesNow();
  for (const { title } of left) title.hidden = left.length < 2;
  section.hidden = left.length === 0;
  if (still && moved()) {
    place(all, before.map((x) => x.box));
    for (const x of before) {
      place(x.list, x.items);
      x.title.hidden = x.hidden;
    }
    section.hidden = before.length === 0;
  }
}

/**
 * Brings the list and the tools up to date. With "still", nothing on
 * screen moves: what does not fit that way is left out, and the result is how
 * many new or changed events are waiting.
 */
export function updateList({ events, until }: Live, still: boolean, showTools: () => void): number {
  const root = el('static-list');
  const city = el('browse').dataset.city;
  const lists = [...root.querySelectorAll<HTMLElement>('ul.events')];
  const tools = [...document.querySelectorAll<HTMLElement>('.tools > *')];
  const toggled = [...lists.map((l) => l.closest('section')!), el('no-events'), ...tools];

  const before = lists.map(itemsOf);
  const old = new Map(before.flat().map((item) => [item.dataset.id!, item]));
  const now = Date.now();
  const here = events.filter((e) => !city || e.citySlug === city);
  const current = new Set(here.map((e) => e.id));
  const groups = groupDates(here, now);
  const repeated = new Set(groups.flatMap(({ event: e }) => (isFeatured(e, now) ? [] : (e.series ?? []))));
  /** The dates of a card that the answer did not reach: they stay. */
  const beyond = (item?: HTMLElement) =>
    until === null ? [] : readDates(item?.dataset.dates).filter((x) => x.day >= until && !current.has(x.id));
  const unreached = (item: HTMLElement) => beyond(item).some((x) => x.id === item.dataset.id);
  /** The whole card stays, unless its event has an earlier date now. */
  const stays = (item: HTMLElement) => unreached(item) && !repeated.has(item.dataset.series ?? '');
  const bySeries = new Map(before.flat().flatMap((item) => (item.dataset.series ? [[item.dataset.series, item]] : [])));
  let waiting = 0;
  const wanted = lists.map((list, i) => {
    const { group, limit } = list.dataset;
    const max = limit ? Number(limit) : undefined;
    const itemOf = (dates: Dates<SiteEvent>) => {
      const { event: e, others } = dates;
      const series = isFeatured(e, now) ? null : e.series;
      const later = series ? beyond(bySeries.get(series)) : [];
      const more = others.length + later.length;
      const look = cardLook(e, more);
      const known = old.get(e.id);
      if (known?.dataset.look === look) return known;
      waiting++;
      const fresh = card({ ...toFeed(e), path: livePath(e.id), more: moreDates(more) });
      fresh.dataset.look = look;
      fresh.dataset.dates = [datesMark(dates), ...later.map((x) => `${x.id}:${x.day}`)].join(' ');
      if (series) fresh.dataset.series = series;
      return fresh;
    };
    const all = [
      ...groups
        .filter(({ event: e }) => !group || (group === 'weekend') === isThisWeekend(e, now, e.timezone))
        .map((x) => ({ until: x.event.featuredUntil, item: () => itemOf(x) })),
      ...before[i].filter(stays)
        .map((item) => ({ until: Number(item.querySelector<HTMLElement>('.featured')?.dataset.until ?? 0), item: () => item })),
    ];
    return lift(all, now, (x) => x.until).slice(0, max).map((x) => x.item());
  });

  const hidden = toggled.map((x) => x.hidden);
  const moved = watchScreen();
  lists.forEach((list, i) => {
    place(list, wanted[i]);
    list.closest('section')!.hidden = wanted[i].length === 0;
  });
  el('no-events').hidden = wanted.some((items) => items.length > 0);
  showTools();
  if (!still || !moved()) return 0;

  // Back to how it was. The browser has not painted any of this.
  lists.forEach((list, i) => place(list, before[i]));
  toggled.forEach((x, i) => (x.hidden = hidden[i]));
  const heights = [...old].filter(([id, item]) => !current.has(id) && !unreached(item)).map(([, item]) => [item, item.offsetHeight] as const);
  for (const [item, height] of heights) {
    const card = item.querySelector('article')!;
    card.classList.add('gone');
    card.replaceChildren(node('p', t('site.gone')));
    item.style.height = `${height}px`;
  }
  return waiting;
}
