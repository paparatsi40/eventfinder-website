// Puts the live events into the list of the HTML without moving what is on screen.
import { countryName } from './countries.ts';
import { formatCity, isThisWeekend, type SiteEvent } from './events.ts';
import { EVENT_TYPES } from './event-types.ts';
import { toFeed, type FeedEvent } from './feed.ts';
import { livePath, type Live } from './live.ts';
import { el, node } from './ui.ts';

/** The same card as src/components/EventList.astro. */
export function card(e: FeedEvent): HTMLLIElement {
  const type = EVENT_TYPES[e.type].name;
  const body = node('div', '', { className: 'body' });
  const title = node('h3');
  title.append(node('a', e.title, { href: e.path }));
  const tags = node('p', '', { className: 'tags' });
  if (e.price) tags.append(node('span', e.price, { className: 'tag solid' }), ' ');
  tags.append(node('span', type, { className: 'tag' }));
  body.append(node('p', e.short, { className: 'when' }), title, node('p', e.where), tags);
  const article = node('article', '', { className: 'event-card' });
  article.append(
    e.image
      ? node('img', '', { referrerPolicy: 'no-referrer', loading: 'lazy', alt: '', width: 640, height: 360, src: e.image })
      : node('div', type, { className: `noimg type-${e.type}`, ariaHidden: 'true' }),
    body,
  );
  const item = node('li');
  item.dataset.id = e.id;
  item.dataset.day = String(e.day);
  item.append(article);
  return item;
}

/** What a card shows. Browsers may put other kinds of space inside times. */
const look = (item: HTMLElement): string =>
  [item.querySelector('img')?.src, ...[...item.querySelectorAll('h3, p')].map((x) => x.textContent)]
    .join('|')
    .replace(/\s+/g, '');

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

const countText = (n: number) => (n === 1 ? '1 event' : `${n} events`);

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
    const link = node('a', formatCity(first, false), { href: `/?q=${encodeURIComponent(formatCity(first))}` });
    link.append(node('span', countText(rest.length + 1)));
    const item = node('li');
    item.dataset.city = slug;
    item.append(link);
    let box = itemsOf(all).find((x) => x.dataset.country === first.country);
    if (!box) {
      box = node('div');
      box.dataset.country = first.country;
      box.append(node('h3', countryName(first.country, 'en')), node('ul', '', { className: 'cities' }));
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
  /** Of days that the answer did not reach: they stay. */
  const unknown = (item: HTMLElement) => until !== null && Number(item.dataset.day) >= until && !current.has(item.dataset.id!);
  let waiting = 0;
  const wanted = lists.map((list, i) => {
    const { group, limit } = list.dataset;
    const max = limit ? Number(limit) : undefined;
    const items = here
      .filter((e) => !group || (group === 'weekend') === isThisWeekend(e, now, e.timezone))
      .slice(0, max)
      .map((e) => {
        const fresh = card({ ...toFeed(e), path: livePath(e.id) });
        const known = old.get(e.id);
        if (known && look(known) === look(fresh)) return known;
        waiting++;
        return fresh;
      });
    return [...items, ...before[i].filter(unknown)].slice(0, max);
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
  const heights = [...old].filter(([id, item]) => !current.has(id) && !unknown(item)).map(([, item]) => [item, item.offsetHeight] as const);
  for (const [item, height] of heights) {
    const card = item.querySelector('article')!;
    card.classList.add('gone');
    card.replaceChildren(node('p', 'This event is no longer listed.'));
    item.style.height = `${height}px`;
  }
  return waiting;
}
