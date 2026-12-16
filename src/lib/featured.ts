// Featured events: published ones whose "featuredUntil" is in the future. Nobody has to take
// the mark away: when that moment passes, they are like the rest.
import { pageLang, t } from '../i18n/index.ts';
import { localeOf } from './countries.ts';
import { endsAt, isUpcoming, isVisible, startsAt, type SiteEvent } from './events.ts';
import { ACTIVATION_HOURS, FEATURED_CURRENCY, FEATURED_MAX_DAYS, FEATURED_PRICE, SALES_LINK } from './featured-config.ts';
import { node } from './ui.ts';

/** How many go first in a list, so that it never starts with a screen of paid places only. */
export const TOP = 2;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const isFeatured = (e: Pick<SiteEvent, 'featuredUntil' | 'status'>, now: number): boolean =>
  e.status === 'published' && (e.featuredUntil ?? 0) > now;

/** The first featured ones go to the top, in the order they had. The rest of the list does not change. */
export function lift<T>(list: T[], now: number, untilOf: (item: T) => number | null): T[] {
  const top = new Set(list.filter((x) => (untilOf(x) ?? 0) > now).slice(0, TOP));
  return [...top, ...list.filter((x) => !top.has(x))];
}

/** When the place of an event would end if it started now. */
export const featuredLimit = (e: SiteEvent, now: number): number => Math.min(endsAt(e) ?? 0, now + FEATURED_MAX_DAYS * DAY);

/** "Jan 9, 2027, 4:00 PM", where the event is. */
export const momentText = (ms: number, e: Pick<SiteEvent, 'country' | 'timezone'>, lang = pageLang()): string =>
  new Intl.DateTimeFormat(localeOf(e.country, lang), { dateStyle: 'medium', timeStyle: 'short', timeZone: e.timezone }).format(ms);

/** "$5", and "$5 USD" in Spanish, because many countries write their own money with the same sign. */
export function priceText(lang = pageLang()): string {
  const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: FEATURED_CURRENCY, minimumFractionDigits: 0 }).format(FEATURED_PRICE);
  return lang === 'es' ? `${price} ${FEATURED_CURRENCY}` : price;
}

/** When its place goes on sale: earlier, it could be over before the event. */
export const onSaleFrom = (e: SiteEvent): number => startsAt(e)! - FEATURED_MAX_DAYS * DAY;

/** Why an event cannot be bought a place, or null when it can. */
export function whyNot(e: SiteEvent, now: number): 'hidden' | 'cancelled' | 'past' | 'already' | 'early' | 'soon' | null {
  if (!isVisible(e)) return 'hidden';
  if (e.status === 'cancelled') return 'cancelled';
  if (!isUpcoming(e, now)) return 'past';
  if (isFeatured(e, now)) return 'already';
  if (now < onSaleFrom(e)) return 'early';
  // It could be over before somebody activates it.
  return endsAt(e)! <= now + ACTIVATION_HOURS * HOUR ? 'soon' : null;
}

/**
 * The page of Stripe. It gets the id of the event and nothing else. Stripe takes letters, numbers,
 * dashes and underscores, up to 200, and drops anything else without a word: isValidId is stricter.
 */
export function paymentUrl(id: string): string {
  const url = new URL(SALES_LINK);
  url.searchParams.set('client_reference_id', id);
  return url.href;
}

/** The same label as src/components/Featured.astro. */
export function featuredLabel(until: number): HTMLElement {
  const label = node('details', '', { className: 'featured' });
  label.dataset.until = String(until);
  const name = node('summary', t('site.featured'));
  name.append(' ', node('span', t('site.ad')));
  label.append(name, node('p', t('site.featuredWhy')));
  return label;
}

let timer: ReturnType<typeof setTimeout>;

/** On a page that stays open: takes the labels away when their time is over. */
export function watchFeatured(after?: () => void): void {
  clearTimeout(timer);
  const labels = [...document.querySelectorAll<HTMLElement>('.featured[data-until]')];
  if (labels.length === 0) return;
  const next = Math.min(...labels.map((x) => Number(x.dataset.until)));
  timer = setTimeout(() => {
    for (const x of labels) if (Number(x.dataset.until) <= Date.now()) x.remove();
    after?.();
    watchFeatured(after);
  }, Math.min(Math.max(next - Date.now(), 0) + 50, 2 ** 31 - 1));
}
