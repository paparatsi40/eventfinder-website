// Search box, filters and list/map switch of src/components/Browse.astro. The
// list in the HTML is complete as it is; once the page has loaded, the events
// that changed since the last build are brought in.
import { localPath, pageLang, t } from '../i18n/index.ts';
import { countryIn } from './countries.ts';
import { findElsewhere } from './elsewhere.ts';
import { isEventType, type EventType } from './event-types.ts';
import { matches, type FeedEvent } from './feed.ts';
import { card, updateCities, updateList } from './live-list.ts';
import { loadUpcoming, mergeFeed, type Live } from './live.ts';
import { el, node } from './ui.ts';

/** A search does not wait longer than this for the live events. */
const PATIENCE_MS = 1500;

let built: Promise<FeedEvent[]> | undefined;

function loadBuilt(): Promise<FeedEvent[]> {
  built ??= fetch(localPath('/events.json')).then((res) => {
    if (!res.ok) throw new Error(`events.json answered ${res.status}`);
    return res.json() as Promise<FeedEvent[]>;
  });
  built.catch(() => (built = undefined)); // Try again next time.
  return built;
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
  /** The events that the search or the map shows; null while neither is open. */
  let shown: FeedEvent[] | null = null;
  let live: Live | null = null;
  let loading: Promise<void> | undefined;

  const queryNow = () => input?.value.trim() ?? '';
  const typeNow = () => (isEventType(types.value) ? types.value : null);

  const select = (events: FeedEvent[]): FeedEvent[] => {
    const [query, type] = [queryNow(), typeNow()];
    return events.filter(
      (e) =>
        e.end > Date.now() && (!city || e.citySlug === city) && (!type || e.type === type) && (!query || matches(e, query)),
    );
  };

  const addType = (id: EventType) => {
    if (![...types.options].some((o) => o.value === id)) types.add(new Option(t(`type.${id}`), id));
    types.closest('label')!.hidden = false;
  };

  /** The tools that make sense with the live events. */
  function showTools() {
    const here = live!.events.filter((e) => !city || e.citySlug === city);
    for (const id of new Set(here.map((e) => e.eventType))) {
      addType(id);
    }
    el('views').hidden &&= !here.some((e) => e.coords);
    types.closest('label')!.hidden = types.options.length < 2;
  }

  function showCities() {
    const cities = document.getElementById('cities');
    if (cities) cities.hidden = queryNow() !== '' || typeNow() !== null || cities.querySelector('li') === null;
  }

  function offer(count: number) {
    const text = count > 0 ? t('site.newEvents', { n: count }) : t('site.goneEvents');
    const button = node('button', text, { type: 'button', className: 'btn' });
    button.addEventListener('click', () => {
      el('news').replaceChildren();
      updateList(live!, false, showTools);
      updateCities(live!, false);
      void update();
    });
    el('news').replaceChildren(button);
  }

  /** Never fails: without an answer, the page stays as it was built. */
  function loadLive(): Promise<void> {
    loading ??= loadUpcoming(Date.now(), city).then(
      async (answer) => {
        live = answer;
        const waiting = updateList(answer, true, showTools);
        updateCities(answer, true);
        showCities();
        if (waiting > 0) return offer(waiting);
        // A search was faster than the live events.
        const before = shown;
        if (!before) return;
        const found = select(mergeFeed(await loadBuilt().catch(() => []), answer));
        if (shown !== before || JSON.stringify(found) === JSON.stringify(before)) return;
        const old = new Set(before.map((e) => JSON.stringify(e)));
        offer(found.filter((e) => !old.has(JSON.stringify(e))).length);
      },
      (error) => console.warn('The live events are not available', error),
    );
    return loading;
  }

  async function update() {
    const turn = ++latest;
    const [query, type] = [queryNow(), typeNow()];
    const filter = [query && `“${query}”`, type && t(`type.${type}`)].filter(Boolean).join(', ');
    const plain = !filter && view === 'list';
    let found: FeedEvent[] = [];
    let status = '';
    let failed = false;
    if (!plain) {
      try {
        if (!live) await Promise.race([loadLive(), new Promise((done) => setTimeout(done, PATIENCE_MS))]);
        const events = live ? mergeFeed(await loadBuilt().catch(() => []), live) : await loadBuilt();
        if (turn !== latest) return;
        found = select(events);
        if (view === 'map' && found.length > 0) {
          el('map-view').hidden = false; // Leaflet needs to measure it.
          map ??= import('./map.ts').then(({ showEvents }) => showEvents(el('map')));
          const draw = await map;
          if (turn !== latest) return;
          draw(found);
          const unplaced = found.filter((e) => e.lat === null).length;
          if (unplaced > 0) status = t('site.unplaced', { n: unplaced });
        }
      } catch (error) {
        console.error(error);
        failed = true;
        status = t('site.offline');
      }
    }
    const empty = !plain && !failed && found.length === 0;
    const elsewhere = empty && query && !city ? await findElsewhere(query) : null;
    if (turn !== latest) return; // A newer search took over.
    document.documentElement.classList.toggle('searching', !plain && !failed);
    shown = plain || failed ? null : found;
    if (filter && found.length > 0) status = `${t('site.foundFor', { filter, n: found.length })} ${status}`;
    el('browse-status').textContent = status;
    el('no-results').hidden = !empty;
    const land = elsewhere ? countryIn(elsewhere.country, pageLang()) : '';
    el('no-results-title').textContent =
      elsewhere && !elsewhere.also ? t('site.notHere', { country: land })
      : filter ? t('site.noneFor', { filter }) : t('site.noPlans');
    el('not-here').textContent = !elsewhere ? '' : elsewhere.also
      ? t('site.notThere', { country: land })
      : t('site.notHereWhy', { query, countries: el('not-here').dataset.countries! });
    el('not-here').hidden = !elsewhere;
    el('invite').hidden = elsewhere !== null && !elsewhere.also;
    el('static-list').hidden = !plain && !failed;
    el('map-view').hidden = view !== 'map' || empty || failed;
    el('results').hidden = plain || view === 'map' || empty || failed;
    el('results').replaceChildren(...(filter && view === 'list' ? found.map(card) : []));
    showCities();
  }

  for (const button of el('views').querySelectorAll('button')) {
    button.addEventListener('click', () => {
      view = button.value as typeof view;
      for (const b of el('views').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
      void update();
    });
  }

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
  const type = params.get('type') ?? '';
  // A type that only a new event has is not among the options yet.
  if (isEventType(type)) addType(type);
  types.value = isEventType(type) ? type : '';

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
      root.scrollIntoView();
    });
    input.value = params.get('q') ?? '';
  }
  for (const link of document.querySelectorAll<HTMLElement>('a[data-type]')) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return; // In another tab.
      event.preventDefault();
      const type = link.dataset.type as EventType;
      addType(type);
      types.value = type;
      remember('type', type);
      root.scrollIntoView();
      void update();
    });
  }
  if (queryNow() || typeNow()) void update();
  else document.documentElement.classList.remove('searching');

  // After everything the page needs, and when the browser has nothing better to do.
  const whenIdle = () => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => void loadLive(), { timeout: 2000 });
    else setTimeout(() => void loadLive(), 200);
  };
  if (document.readyState === 'complete') whenIdle();
  else addEventListener('load', whenIdle, { once: true });
}
