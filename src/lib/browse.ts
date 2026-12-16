// Search box and list/map switch of src/components/Browse.astro. The list in the
// HTML stays as it is until somebody searches or opens the map.
import { EVENT_TYPES, isEventType } from './event-types.ts';
import { matches, type FeedEvent } from './feed.ts';
import { el, node } from './ui.ts';

let feed: Promise<FeedEvent[]> | undefined;

function loadFeed(): Promise<FeedEvent[]> {
  feed ??= fetch('/events.json').then((res) => {
    if (!res.ok) throw new Error(`events.json answered ${res.status}`);
    return res.json() as Promise<FeedEvent[]>;
  });
  feed.catch(() => (feed = undefined)); // Try again next time.
  return feed;
}

/** The same card as src/components/EventList.astro. */
function card(e: FeedEvent): HTMLElement {
  const body = node('div', '', { className: 'body' });
  const title = node('h3');
  title.append(node('a', e.title, { href: e.path }));
  body.append(title, node('p', e.when, { className: 'when' }), node('p', e.place), node('p', EVENT_TYPES[e.type].name));
  const article = node('article', '', { className: 'event-card' });
  article.append(
    e.image
      ? node('img', '', { referrerPolicy: 'no-referrer', loading: 'lazy', alt: '', width: 640, height: 360, src: e.image })
      : node('div', '', { className: 'noimg' }),
    body,
  );
  const item = node('li');
  item.append(article);
  return item;
}

export function setUpBrowse(): void {
  const root = el('browse');
  const city = root.dataset.city;
  const form = document.getElementById('search') as HTMLFormElement | null;
  const input = form?.querySelector('input');
  const types = el<HTMLSelectElement>('type');
  let view: 'list' | 'map' = 'list';
  let latest = 0;
  let map: Promise<(events: FeedEvent[]) => void> | undefined;

  async function update() {
    const turn = ++latest;
    const query = input?.value.trim() ?? '';
    const type = isEventType(types.value) ? types.value : null;
    const filter = [query && `“${query}”`, type && EVENT_TYPES[type].name].filter(Boolean).join(', ');
    const plain = !filter && view === 'list';
    let found: FeedEvent[] = [];
    let status = '';
    if (!plain) {
      try {
        const events = await loadFeed();
        found = events.filter(
          (e) => e.end > Date.now() && (!city || e.citySlug === city) && (!type || e.type === type) && (!query || matches(e, query)),
        );
        if (view === 'map' && found.length > 0) {
          el('map-view').hidden = false; // Leaflet needs to measure it.
          map ??= import('./map.ts').then(({ showEvents }) => showEvents(el('map')));
          const draw = await map;
          if (turn !== latest) return;
          draw(found);
          const unplaced = found.filter((e) => e.lat === null).length;
          if (unplaced > 0) status = `Not on the map, only in the list: ${unplaced}.`;
        }
      } catch (error) {
        console.error(error);
        status = 'We could not load the events. Check your connection and try again.';
      }
    }
    if (turn !== latest) return; // A newer search took over.
    const failed = status.startsWith('We could');
    const empty = !plain && !failed && found.length === 0;
    if (filter && found.length > 0) status = `Events found for ${filter}: ${found.length}. ${status}`;
    el('browse-status').textContent = status;
    el('no-results').hidden = !empty;
    el('no-results-title').textContent = filter ? `No upcoming events found for ${filter}` : 'No upcoming events';
    el('static-list').hidden = !plain && !failed;
    el('map-view').hidden = view !== 'map' || empty || failed;
    el('results').hidden = plain || view === 'map' || empty || failed;
    el('results').replaceChildren(...(filter && view === 'list' ? found.map(card) : []));
    const cities = document.getElementById('cities');
    if (cities) cities.hidden = filter !== '';
  }

  for (const button of el('views').querySelectorAll('button')) {
    button.addEventListener('click', () => {
      view = button.value as typeof view;
      for (const b of el('views').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
      void update();
    });
  }
  el('views').hidden = root.dataset.mappable === undefined;

  const remember = (name: string, value: string) => {
    const url = new URL(location.href);
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    history.replaceState(null, '', url);
  };
  const params = new URLSearchParams(location.search);
  types.addEventListener('change', () => {
    remember('type', types.value);
    void update();
  });
  types.closest('label')!.hidden = types.options.length < 2;
  types.value = params.get('type') ?? '';
  if (types.selectedIndex < 0) types.value = '';

  if (form && input) {
    let timer: ReturnType<typeof setTimeout>;
    const search = () => {
      remember('q', input.value.trim());
      void update();
    };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(search, 200);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      clearTimeout(timer);
      search();
    });
    form.hidden = false;
    input.value = params.get('q') ?? '';
  }
  if (input?.value || types.value) void update();
}
