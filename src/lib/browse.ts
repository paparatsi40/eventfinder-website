// Search box, filters and list/map switch of src/components/Browse.astro. The
// list in the HTML is complete as it is; once the page has loaded, the events
// that changed since the last build are brought in.
import { localPath, pageLang, t } from '../i18n/index.ts';
import { countryIn } from './countries.ts';
import { findElsewhere } from './elsewhere.ts';
import { isEventType, type EventType } from './event-types.ts';
import { lift, watchFeatured } from './featured.ts';
import { matches, type FeedEvent } from './feed.ts';
import { card, updateCities, updateList } from './live-list.ts';
import { loadUpcoming, mergeFeed, type Live } from './live.ts';
import {
  byDistance, cityNamed, distanceText, placeAt, radiusKm, radiusText, recallPlace, rememberPlace, toRemember, type Place,
} from './near.ts';
import { groupDates, moreDates } from './repeats.ts';
import { el, node } from './ui.ts';

/** A search does not wait longer than this for the live events. */
const PATIENCE_MS = 1500;
/** Time to find where somebody is, the question for permission included. */
const LOCATE_MS = 20_000;
/** How many events to show when none is near. */
const FAR_COUNT = 12;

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
  let map: ReturnType<typeof import('./map.ts').showEvents> | undefined;
  /** The events that the search or the map shows; null while neither is open. */
  let shown: FeedEvent[] | null = null;
  let live: Live | null = null;
  let loading: Promise<void> | undefined;
  /** The list is about the events around it. Only on the home page. */
  let place = city ? null : recallPlace();
  /** Beyond the radius too. */
  let everywhere = false;

  const queryNow = () => input?.value.trim() ?? '';
  const typeNow = () => (isEventType(types.value) ? types.value : null);

  const select = (events: FeedEvent[]): FeedEvent[] => {
    const [query, type] = [queryNow(), typeNow()];
    return events.filter(
      (e) =>
        e.end > Date.now() && (!city || e.citySlug === city) && (!type || e.type === type) && (!query || matches(e, query)),
    );
  };

  /** One card, or one pin, for all the dates of an event. */
  const joined = (events: FeedEvent[]): FeedEvent[] =>
    groupDates(events, Date.now()).map(({ event, others }) => (others.length > 0 ? { ...event, more: moreDates(others.length) } : event));

  /** The events around the place, closest first. */
  function around(events: FeedEvent[], at: Place): { found: FeedEvent[]; status: string; more: boolean; km: number } {
    const all = byDistance(events, at);
    const inside = all.filter((x) => x.km !== null && x.km <= radiusKm(at.country));
    // Only the near ones go first: somebody asked for what is close.
    const near = lift(inside, Date.now(), (x) => x.event.featuredUntil);
    const some = everywhere ? [...near, ...all.slice(inside.length)] : inside.length > 0 ? near : all.slice(0, FAR_COUNT);
    const vars = { radius: radiusText(at.country), n: some.length, city: at.name };
    const what = t(everywhere ? 'near.all' : inside.length > 0 ? 'near.within' : typeNow() ? 'near.farType' : 'near.far', vars);
    return {
      found: some.map(({ event, km }) =>
        km === null ? event : { ...event, distance: distanceText(km, at.country, event.approximate) }),
      status: at.exact ? what : `${what} ${t(at.name ? 'near.fromCity' : 'near.fromSaved', vars)}`,
      more: some.length < all.length,
      // For the map: all of the near ones, or the first of the far ones.
      km: (inside.length > 0 ? inside.at(-1) : some.slice(0, 3).filter((x) => x.km !== null).at(-1))?.km ?? radiusKm(at.country),
    };
  }

  /** What a search or a type shows, by date. */
  const listed = (events: FeedEvent[]) => lift(events, Date.now(), (e) => e.featuredUntil);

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
        watch();
        if (waiting > 0) return offer(waiting);
        // A search was faster than the live events.
        const before = shown;
        if (!before) return;
        const now = joined(select(mergeFeed(await loadBuilt().catch(() => []), answer)));
        const found = place && !queryNow() ? around(now, place).found : listed(now);
        if (shown !== before || JSON.stringify(found) === JSON.stringify(before)) return;
        const old = new Set(before.map((e) => JSON.stringify(e)));
        offer(found.filter((e) => !old.has(JSON.stringify(e))).length);
      },
      (error) => console.warn('The live events are not available', error),
    );
    return loading;
  }

  const liveOrLate = () => live ?? Promise.race([loadLive(), new Promise((done) => setTimeout(done, PATIENCE_MS))]);

  async function update() {
    const turn = ++latest;
    const [query, type] = [queryNow(), typeNow()];
    const filter = [query && `“${query}”`, type && t(`type.${type}`)].filter(Boolean).join(', ');
    const plain = !filter && view === 'list' && !place;
    /** A search with words looks everywhere. */
    const near = query ? null : place;
    let more = false;
    let found: FeedEvent[] = [];
    let status = '';
    let failed = false;
    if (!plain) {
      try {
        await liveOrLate();
        const events = live ? mergeFeed(await loadBuilt().catch(() => []), live) : await loadBuilt();
        if (turn !== latest) return;
        found = joined(select(events));
        let km = 0;
        if (near) ({ found, status, more, km } = around(found, near));
        else found = listed(found);
        if (view === 'map' && found.length > 0) {
          el('map-view').hidden = false; // Leaflet needs to measure it.
          map ??= import('./map.ts').then(({ showEvents }) => showEvents(el('map')));
          const draw = await map;
          if (turn !== latest) return;
          const label = near && t(near.exact ? 'near.you' : near.name ? 'near.center' : 'near.area', { city: near.name });
          draw(found, near && { lat: near.lat, lng: near.lng, label: label!, km });
          const unplaced = found.filter((e) => e.lat === null).length;
          if (unplaced > 0) status = `${status} ${t('site.unplaced', { n: unplaced })}`.trim();
        }
      } catch (error) {
        console.error(error);
        failed = true;
        more = false;
        status = t('site.offline');
      }
    }
    const empty = !plain && !failed && found.length === 0;
    const elsewhere = empty && query && !city ? await findElsewhere(query) : null;
    if (turn !== latest) return; // A newer search took over.
    document.documentElement.classList.toggle('searching', !plain && !failed);
    shown = plain || failed ? null : found;
    if (filter && !near && found.length > 0) status = `${t('site.foundFor', { filter, n: found.length })} ${status}`;
    el('browse-status').textContent = empty ? '' : status;
    el('no-results').hidden = !empty;
    showPlace(failed ? null : near, more && !empty);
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
    el('results').replaceChildren(...(!plain && view === 'list' ? found.map(card) : []));
    showCities();
    watch();
  }

  const watch = () => watchFeatured(() => shown && void update());

  /** The heading and the buttons that go with a place. */
  function showPlace(near: Place | null, more: boolean) {
    const heading = document.getElementById('browse-title');
    if (city || !heading) return;
    document.documentElement.classList.toggle('near', place !== null);
    document.documentElement.classList.toggle('near-ready', near !== null);
    heading.textContent = !near ? heading.dataset.title! : near.name ? t('near.title', { city: near.name }) : t('near.titleFar');
    el('near-links').hidden = !near;
    el('stop-near').hidden = near?.by !== 'location';
    el('more-far').hidden = !more;
  }

  const everyEvent = async () => {
    const [built] = await Promise.all([loadBuilt().catch(() => []), liveOrLate()]);
    return (live ? mergeFeed(built, live) : built).filter((e) => e.end > Date.now());
  };

  /** A search that names a city with events: the next visit opens there. */
  async function chooseCity(query: string) {
    const chosen = cityNamed(query, await everyEvent());
    if (!chosen) return;
    place = chosen;
    everywhere = false;
    rememberPlace(chosen);
  }

  function setUpNear(input: HTMLInputElement) {
    const button = el<HTMLButtonElement>('near-me');
    const say = (text: string) => (el('near-message').textContent = text);
    const setPlace = (to: Place | null) => {
      place = to;
      everywhere = false;
      rememberPlace(to);
      say('');
    };
    const clearSearch = () => {
      input.value = '';
      remember('q', '');
    };

    async function found(at: { lat: number; lng: number }) {
      const events = await everyEvent();
      const here = placeAt(at, events);
      // Without any event, the list says it and invites to post one.
      if (!here) return events.length > 0 ? say(t('near.noEvents')) : root.scrollIntoView();
      setPlace(here);
      rememberPlace(toRemember(here, events));
      clearSearch();
      await update();
      root.scrollIntoView();
    }

    // Only here is the location asked for.
    button.addEventListener('click', () => {
      if (!('geolocation' in navigator)) return say(t('near.failed'));
      let waiting = true;
      /** The first answer counts. A late one could take away what the person does now. */
      const settle = (text: string): boolean => {
        const first = waiting;
        waiting = false;
        clearTimeout(timer);
        if (first) say(text);
        button.disabled = false;
        return first;
      };
      // Some browsers never answer when the question is closed.
      const timer = setTimeout(() => settle(t('near.slow')), LOCATE_MS);
      button.disabled = true;
      say(t('near.finding'));
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (settle('')) void found({ lat: coords.latitude, lng: coords.longitude });
        },
        ({ code }) => settle(t(code === 1 ? 'near.denied' : code === 3 ? 'near.slow' : 'near.failed')),
        { timeout: LOCATE_MS / 2, maximumAge: 5 * 60_000 },
      );
    });

    // The shortcut of the installed app. Anywhere else, a link does not ask for the location on its own.
    if (params.has('near')) {
      remember('near', '');
      if (document.documentElement.classList.contains('standalone')) button.click();
      else button.focus();
    }

    el('change-city').addEventListener('click', () => {
      setPlace(null);
      clearSearch();
      void update();
      input.focus({ preventScroll: true });
      input.form!.scrollIntoView({ block: 'center' });
    });
    el('stop-near').addEventListener('click', () => {
      setPlace(null);
      void update();
      el('browse-title').scrollIntoView({ block: 'center' });
    });
    el('more-far').querySelector('button')!.addEventListener('click', () => {
      everywhere = true;
      void update();
    });
    // The list of cities: the link opens the page of the city, and the home page will open there.
    document.getElementById('cities')?.addEventListener('click', (event) => {
      const item = (event.target as HTMLElement).closest<HTMLElement>('li[data-at]');
      const [lat, lng] = item?.dataset.at?.split(',').map(Number) ?? [];
      const name = item?.querySelector('a')?.firstChild?.textContent?.trim().replace(/\s+/g, ' ');
      const country = item?.closest<HTMLElement>('[data-country]')?.dataset.country;
      if (name && country && Number.isFinite(lat) && Number.isFinite(lng)) rememberPlace({ lat, lng, name, country, by: 'city' });
    });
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
      void chooseCity(input.value);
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
  if (!city && form && input) setUpNear(input);
  if (queryNow() || typeNow() || place) void update();
  else document.documentElement.classList.remove('searching', 'near');
  watch();

  // After everything the page needs, and when the browser has nothing better to do.
  const whenIdle = () => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => void loadLive(), { timeout: 2000 });
    else setTimeout(() => void loadLive(), 200);
  };
  if (document.readyState === 'complete') whenIdle();
  else addEventListener('load', whenIdle, { once: true });
}
