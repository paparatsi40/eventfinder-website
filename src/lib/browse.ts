// Search box, filters and list/map switch of src/components/Browse.astro. The
// list in the HTML is complete as it is; once the page has loaded, the events
// that changed since the last build are brought in.
import { count } from './count.ts';
import { localPath, pageLang, t } from '../i18n/index.ts';
import { countryIn } from './countries.ts';
import { findElsewhere, type Elsewhere } from './elsewhere.ts';
import { isEventType, type EventType } from './event-types.ts';
import { lift, watchFeatured } from './featured.ts';
import { matches, type FeedEvent } from './feed.ts';
import { card, updateCities, updateList } from './live-list.ts';
import { changedLately, loadUpcoming, mergeFeed, onChange, type Live } from './live.ts';
import {
  byDistance, cityNamed, distanceText, placeAt, radiusKm, radiusText, recallPlace, rememberPlace, toRemember, type Place,
} from './near.ts';
import { slugOfPlace, findTown, likelyCountry, loadTowns, partsOf, placeOfTown, suggestTowns, townAt, type Town } from './towns.ts';
import { groupDates, moreDates } from './repeats.ts';
import { el, node } from './ui.ts';

/** A search does not wait longer than this for the live events. */
const PATIENCE_MS = 1500;
/** Time to find where somebody is, the question for permission included. */
const LOCATE_MS = 20_000;
/** The lists of towns may be slow. After this, the closest city with events gives the name. */
const TOWNS_MS = 6000;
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
  /** The city that the search names, which the person may take as theirs. */
  let named: Place | null = null;
  /** The search was sent, or came in the address: the cities of all the countries count. */
  let sent = new URLSearchParams(location.search).has('q');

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
        // Who has just changed an event expects to see it: nothing waits for a button.
        const still = !changedLately(Date.now());
        const waiting = updateList(answer, still, showTools);
        updateCities(answer, still);
        showCities();
        watch();
        if (waiting > 0) return offer(waiting);
        // A search was faster than the live events.
        const before = shown;
        if (!before) return;
        const now = joined(select(mergeFeed(await loadBuilt().catch(() => []), answer)));
        if (queryNow() && now.length === 0) return; // Around a city, or nothing.
        const found = place && !queryNow() ? around(now, place).found : listed(now);
        if (shown !== before || JSON.stringify(found) === JSON.stringify(before)) return;
        const old = new Set(before.map((e) => JSON.stringify(e)));
        offer(found.filter((e) => !old.has(JSON.stringify(e))).length);
      },
      (error) => console.warn('The live events are not available', error),
    );
    return loading;
  }

  /** An event changed here while the page was open: the list is asked for again. */
  async function refresh() {
    try {
      live = await loadUpcoming(Date.now(), city);
    } catch (error) {
      return console.warn('The live events are not available', error);
    }
    el('news').replaceChildren();
    updateList(live, false, showTools);
    updateCities(live, false);
    void update();
  }

  const liveOrLate = () => live ?? Promise.race([loadLive(), new Promise((done) => setTimeout(done, PATIENCE_MS))]);

  async function update() {
    const turn = ++latest;
    const [query, type] = [queryNow(), typeNow()];
    const filter = [query && `“${query}”`, type && t(`type.${type}`)].filter(Boolean).join(', ');
    const plain = !filter && view === 'list' && !place;
    /** A search with words looks everywhere. */
    let near = query ? null : place;
    let more = false;
    let found: FeedEvent[] = [];
    let status = '';
    let failed = false;
    /** A city without any event of its own. */
    let first = false;
    let elsewhere: Elsewhere | null = null;
    named = null;
    if (!plain) {
      try {
        await liveOrLate();
        const events = live ? mergeFeed(await loadBuilt().catch(() => []), live) : await loadBuilt();
        if (turn !== latest) return;
        found = joined(select(events));
        let km = 0;
        if (query && !city) {
          if (found.length === 0 && !type) elsewhere = await findElsewhere(query);
          named = cityNamed(query, events.filter((e) => e.end > Date.now()));
          if (!named && (found.length === 0 || sent) && (!elsewhere || elsewhere.also)) {
            const town = await findTown(query, countryNow(), sent);
            named = town && placeOfTown(town);
          }
          if (turn !== latest) return;
          // Nothing has these words, but it is a city: what there is around it.
          if (named && found.length === 0) {
            near = named;
            found = joined(events.filter((e) => e.end > Date.now() && (!type || e.type === type)));
          }
        }
        if (near?.name) {
          const slug = slugOfPlace(near);
          first = !events.some((e) => e.citySlug === slug && e.end > Date.now());
        }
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
        [more, first, named] = [false, false, null];
        status = t('site.offline');
      }
    }
    const empty = !plain && !failed && found.length === 0;
    document.documentElement.classList.toggle('searching', !plain && !failed);
    shown = plain || failed ? null : found;
    if (filter && !near && found.length > 0) status = `${t('site.foundFor', { filter, n: found.length })} ${status}`;
    el('browse-status').textContent = empty ? '' : status;
    // The invitation to be the first says the same, and better.
    el('no-results').hidden = !empty || (first && !type);
    showPlace(failed ? null : near, more && !empty, first && !failed);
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
  function showPlace(near: Place | null, more: boolean, first: boolean) {
    const heading = document.getElementById('browse-title');
    if (city || !heading) return;
    document.documentElement.classList.toggle('near', place !== null || near !== null);
    document.documentElement.classList.toggle('near-ready', near !== null);
    heading.textContent = !near ? heading.dataset.title! : near.name ? t('near.title', { city: near.name }) : t('near.titleFar');
    const mine = near !== null && near === place;
    el('change-city').hidden = !mine;
    el('stop-near').hidden = !mine || near.by !== 'location';
    el('choose-city').hidden = mine;
    el('make-mine').hidden = !named || named.name === place?.name;
    if (named) el('make-mine').textContent = t('near.makeMine', { city: named.name });
    el('first-event').hidden = !first;
    if (first) {
      const { city, state } = partsOf(near!);
      el('first-title').textContent = t('near.first', { city: near!.name });
      el('first-text').textContent = t('near.firstText', { city });
      el<HTMLAnchorElement>('first-post').href = localPath(`/post-your-event/?${new URLSearchParams({ country: near!.country, state, city })}`);
    }
    el('more-far').hidden = !more;
  }

  const everyEvent = async () => {
    const [built] = await Promise.all([loadBuilt().catch(() => []), liveOrLate()]);
    return (live ? mergeFeed(built, live) : built).filter((e) => e.end > Date.now());
  };

  /** Where to look for a city first. */
  function countryNow(): string {
    let last: string | null = null;
    try {
      last = localStorage.getItem('country');
    } catch {
      // Without storage, the browser tells.
    }
    return likelyCountry([place?.country, last], navigator.languages);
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
    const picker = setUpPicker((town) => {
      setPlace(placeOfTown(town));
      clearSearch();
      void update();
      root.scrollIntoView();
    });

    async function found(at: { lat: number; lng: number }) {
      const late = new Promise<null>((done) => setTimeout(() => done(null), TOWNS_MS));
      const [events, town] = await Promise.all([everyEvent(), Promise.race([townAt(at).catch(() => null), late])]);
      const here = town ? { ...placeOfTown(town, 'location'), ...at, exact: true } : placeAt(at, events);
      // Without any event, the list says it and invites to post one.
      if (!here) return events.length > 0 ? say(t('near.noEvents')) : root.scrollIntoView();
      setPlace(here);
      // The center of the city, and never where the person is.
      rememberPlace(town ? placeOfTown(town, 'location') : toRemember(here, events));
      clearSearch();
      await update();
      root.scrollIntoView();
    }

    // Only here is the location asked for.
    button.addEventListener('click', () => {
      count('near');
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
      picker.open();
    });
    el('choose-city').addEventListener('click', () => picker.open());
    el('make-mine').addEventListener('click', () => {
      if (!named) return;
      setPlace(named);
      clearSearch();
      void update();
      root.scrollIntoView();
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
  }

  /** Any town of an active country, with or without events. */
  function setUpPicker(choose: (town: Town) => void) {
    const form = el<HTMLFormElement>('city-picker');
    const country = form.querySelector('select')!;
    const text = form.querySelector('input')!;
    let towns: Town[] = [];
    let offered: Town[] = [];
    const say = (message: string) => (el('city-message').textContent = message);
    const close = () => {
      form.hidden = true;
      text.value = '';
      show();
    };
    function show() {
      offered = suggestTowns(towns, text.value);
      el('city-options').replaceChildren(
        ...offered.map((town) => {
          const item = node('li');
          const button = node('button', `${town.name}, ${town.state}`, { type: 'button', className: 'btn outline' });
          button.addEventListener('click', () => {
            close();
            choose(town);
          });
          item.append(button);
          return item;
        }),
      );
      say(text.value.trim() && towns.length > 0 && offered.length === 0 ? t('near.unknownCity') : '');
    }
    async function load() {
      const code = country.value;
      [towns, offered] = [[], []];
      el('city-options').replaceChildren();
      say(t('near.loadingCities'));
      try {
        const answer = await loadTowns(code);
        if (country.value !== code) return;
        towns = answer;
        show();
      } catch {
        if (country.value === code) say(t('site.offline'));
      }
    }
    country.addEventListener('change', () => void load());
    text.addEventListener('input', show);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (towns.length === 0) return void load(); // It failed before.
      if (offered.length === 0) return text.value.trim() ? undefined : text.focus();
      const [town] = offered;
      close();
      choose(town);
    });
    el('city-cancel').addEventListener('click', close);
    return {
      open() {
        country.value = countryNow();
        form.hidden = false;
        text.focus({ preventScroll: true });
        form.scrollIntoView({ block: 'center' });
        void load();
      },
    };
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
      sent = false;
      timer = setTimeout(search, 200);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      clearTimeout(timer);
      sent = true;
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
  if (!city && form && input) setUpNear(input);
  if (queryNow() || typeNow() || place) void update();
  else document.documentElement.classList.remove('searching', 'near');
  watch();

  // After everything the page needs, and when the browser has nothing better to do.
  const whenIdle = () => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => void loadLive(), { timeout: 2000 });
    else setTimeout(() => void loadLive(), 200);
  };
  onChange(() => void refresh());
  if (document.readyState === 'complete') whenIdle();
  else addEventListener('load', whenIdle, { once: true });
}
