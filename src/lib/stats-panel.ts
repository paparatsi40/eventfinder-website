// The section "Stats" of /admin/: what src/lib/count.ts counted. Only numbers.
import { t, type Key } from '../i18n/index.ts';
import { loadStats } from './backend.ts';
import { isOff, setOff } from './count.ts';
import { citiesCsv, dayOf, daysCsv, funnelOf, lastDays, share, sum, topCities, type Counter, type Counts, type DayStats } from './stats.ts';
import { el, messageFor, node } from './ui.ts';

const DAYS = 30;
const PERIODS: [Key, number][] = [['admin.today', 1], ['admin.days7', 7], ['admin.days30', DAYS]];

/** Names that are the same in every language stay out of the dictionary. */
const NAMES: Record<Counter, Key | string> = {
  visits: 'admin.cVisits', visitors: 'admin.cVisitors',
  ios: 'admin.cApple', android: 'Android', desktop: 'admin.cDesktop', installed: 'admin.cInstalled',
  inApp: 'admin.cInApp', inFacebook: 'Facebook', inInstagram: 'Instagram', inTiktok: 'TikTok', inWhatsapp: 'WhatsApp',
  en: 'English', es: 'Español',
  cityViews: 'admin.cCityViews', eventViews: 'admin.cEventViews', near: 'admin.cNear', calendar: 'admin.cCalendar',
  directions: 'admin.cDirections', website: 'admin.cWebsite', getApp: 'admin.cGetApp', installClicks: 'admin.cInstallClicks',
  installs: 'admin.cInstalls', published: 'admin.cPublished', flyerDownloads: 'admin.cFlyerDownloads', flyerShares: 'admin.cFlyerShares',
};
const nameOf = (c: Counter) => (NAMES[c].startsWith('admin.') ? t(NAMES[c] as Key) : NAMES[c]);

const GROUPS: [Key, Counter[]][] = [
  ['admin.gPeople', ['visits', 'visitors']],
  ['admin.gDevice', ['ios', 'android', 'desktop', 'installed', 'inApp', 'inFacebook', 'inInstagram', 'inTiktok', 'inWhatsapp']],
  ['admin.gLanguage', ['en', 'es']],
  ['admin.gPages', ['cityViews', 'eventViews', 'near', 'calendar', 'directions', 'website', 'getApp', 'installClicks']],
  ['admin.gResults', ['installs', 'published', 'flyerDownloads', 'flyerShares']],
];
/** The columns of the table of days. */
const DAILY: Counter[] = ['visits', 'visitors', 'eventViews', 'cityViews', 'published', 'flyerDownloads', 'flyerShares', 'installs'];

const number = (n: number | undefined) => (n ?? 0).toLocaleString(document.documentElement.lang);

function row(cells: string[], head = false): HTMLTableRowElement {
  const tr = node('tr');
  cells.forEach((text, i) => tr.append(Object.assign(node(head || i === 0 ? 'th' : 'td', text), i === 0 || head ? { scope: head ? 'col' : 'row' } : {})));
  return tr;
}

function fill(id: string, head: string[], rows: (string[] | string)[]): void {
  const table = el<HTMLTableElement>(id);
  const body = node('tbody');
  for (const cells of rows) {
    if (typeof cells !== 'string') {
      body.append(row(cells));
      continue;
    }
    const group = node('tr', '', { className: 'group' });
    group.append(node('th', cells, { colSpan: head.length, scope: 'colgroup' }));
    body.append(group);
  }
  table.replaceChildren(node('thead'), body);
  table.tHead!.append(row(head, true));
}

function save(name: string, text: string): void {
  const link = node('a', '', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function show(days: DayStats[]): void {
  const totals: Counts[] = PERIODS.map(([, n]) => sum(days.slice(0, n)));
  const periods = PERIODS.map(([key]) => t(key));
  fill('stats-totals', ['', ...periods], GROUPS.flatMap(([group, counters]) => [t(group), ...counters.map((c) => [nameOf(c), ...totals.map((x) => number(x[c]))])]));
  const steps = [t('admin.cVisitors'), t('admin.fPublished'), t('admin.fFlyer'), t('admin.fInstalled')];
  fill('stats-funnel', ['', ...steps], totals.map((x, i) => {
    const [first, ...rest] = funnelOf(x);
    return [periods[i], number(first), ...rest.map((n) => [number(n), share(n, first)].filter(Boolean).join(' · '))];
  }));
  const cities = [topCities(days.slice(0, 7), Infinity), topCities(days)];
  const week = new Map(cities[0]);
  fill('stats-cities', [t('admin.city'), periods[1], periods[2]], cities[1].map(([slug, n]) => [slug, number(week.get(slug)), number(n)]));
  el('stats-no-cities').hidden = cities[1].length > 0;
  el('stats-cities').hidden = cities[1].length === 0;
  fill('stats-days', [t('admin.dayUtc'), ...DAILY.map(nameOf)], days.map((d) => [d.day, ...DAILY.map((c) => number(d.counts[c]))]));
}

/** For an administrator, once the page knows that it is one. */
export async function setUpStats(): Promise<void> {
  const off = el<HTMLInputElement>('stats-off');
  off.checked = isOff();
  off.addEventListener('change', () => {
    try {
      setOff(off.checked);
    } catch {
      off.checked = isOff();
    }
  });
  const say = (text: string) => (el('stats-message').textContent = text);
  let days: DayStats[] = [];
  const load = async () => {
    say(t('admin.statsLoading'));
    try {
      const now = Date.now();
      days = lastDays(await loadStats(dayOf(now - (DAYS - 1) * 86_400_000)), now, DAYS);
      show(days);
      el('stats-tables').hidden = false;
      say('');
    } catch (error) {
      say(messageFor(error));
    }
  };
  el('stats-reload').addEventListener('click', () => void load());
  el('stats-csv').addEventListener('click', () => save(`eventfinder-stats-${days[0]?.day}.csv`, daysCsv(days)));
  el('stats-csv-cities').addEventListener('click', () => save(`eventfinder-cities-${days[0]?.day}.csv`, citiesCsv(days)));
  await load();
}
