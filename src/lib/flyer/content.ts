// What a flyer says. No DOM here. Its words are here in both languages, and not in src/i18n,
// because a flyer can be made in either of them on any page.
import type { EventType } from '../event-types.ts';
import { localPath } from '../../i18n/index.ts';
import { spanOf } from '../clock.ts';
import { formatPlace, startsAt, type SiteEvent } from '../events.ts';
import { splitAddress } from '../places.ts';
import { SITE_URL } from '../site.ts';

export type Language = 'en' | 'es';

/** The facts, whether they come from an event or from the form. */
export interface Facts {
  /** Empty while nobody has typed one: the flyer shows an example. */
  title: string;
  type: EventType;
  /** Real instants, or the calendar day at UTC midnight when "timed" is false. */
  start: number | null;
  end: number | null;
  timed: boolean;
  timezone: string;
  venue: string;
  street: string;
  /** "El Centro, CA" */
  city: string;
  /** A short sentence. */
  details: string;
  /** 0 is free. Null: nothing is said. */
  price: number | null;
  /** The price as the organizer wrote it, with its currency. Empty: "price" says it, in dollars. */
  priceText: string;
}

export interface Content {
  title: string;
  label: string;
  city: string;
  /** "Sat, Jan 16", "Saturday, January 16", and their parts. */
  shortDate: string;
  longDate: string;
  weekday: string;
  month: string;
  day: string;
  /** "7 AM" and "7 AM – 1 PM" */
  startTime: string;
  time: string;
  venue: string;
  address: string;
  details: string;
  /** The price and the highlighted phrase, together. */
  badge: string;
  scan: string;
  made: string;
  when: string;
  where: string;
}

const LABELS: Record<EventType, [string, string]> = {
  'yard-sale': ['Yard sale', 'Venta de garaje'], 'farmers-market': ['Farmers market', 'Mercado'],
  community: ['Community', 'Comunidad'], school: ['School event', 'Escuela'], church: ['Faith', 'Iglesia'],
  music: ['Live music', 'Música en vivo'], food: ['Food & drink', 'Comida y bebida'], sports: ['Sports', 'Deportes'],
  arts: ['Arts', 'Arte'], business: ['Business', 'Negocios'], festival: ['Festival', 'Festival'], other: ['Event', 'Evento'],
};

const WORDS = {
  en: { free: 'Free', entry: 'Free entry', scan: 'Scan for details', made: 'Made with EventFinder', daily: 'daily', when: 'When', where: 'Where', title: 'Your event' },
  es: { free: 'Gratis', entry: 'Entrada gratis', scan: 'Escanea para ver detalles', made: 'Hecho con EventFinder', daily: 'todos los días', when: 'Cuándo', where: 'Dónde', title: 'Tu evento' },
};

export const SUGGESTIONS: Record<Language, string[]> = {
  en: ['Free', 'Today', 'Family friendly', 'All ages', 'Rain or shine', 'Everyone welcome'],
  es: ['Gratis', 'Hoy', 'Para toda la familia', 'Todas las edades', 'Todos bienvenidos'],
};

export const MAX_BADGE = 24;
export const MAX_DETAILS = 110;

/** Works at once, and also after a change of the title. Short, so that the code is easy to read. */
export const flyerUrl = (id: string, language: Language): string => SITE_URL + localPath(`/e/?id=${id}`, language);

/** The first sentence, when it is short enough. Half a sentence is worse than none. */
export function firstSentence(text: string): string {
  const line = text.trim().split(/\n/)[0].trim();
  const sentence = line.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? line;
  return line.length <= MAX_DETAILS ? line : sentence.length <= MAX_DETAILS ? sentence : '';
}

export function factsOf(e: SiteEvent): Facts {
  const { street } = splitAddress(e.address, e.city, e.state, e.country);
  const city = [e.city, e.state].filter(Boolean).join(', ');
  const start = startsAt(e);
  return {
    title: e.title, type: e.eventType, start, end: e.endAt, timed: e.startAt !== null,
    timezone: e.startAt !== null ? e.timezone : 'UTC',
    venue: e.venueName || (city || street ? '' : formatPlace(e)), street, city,
    details: firstSentence(e.description), price: e.price, priceText: e.priceText,
  };
}

/** Fixed spaces: "7 AM" stays on one line. */
const whole = (text: string) => text.replaceAll(' ', '\u00a0');
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase();

const DAY = 86_400_000;

export function contentOf(facts: Facts, language: Language, phrase: string, now: number): Content {
  const words = WORDS[language];
  const locale = language === 'es' ? 'es-US' : 'en-US';
  const timeZone = facts.timezone;
  const format = (ms: number | null, options: Intl.DateTimeFormatOptions) =>
    ms === null ? '' : new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(ms);
  const { start, end } = facts;
  const part = (ms: number, options: Intl.DateTimeFormatOptions) => format(ms, options).replaceAll('.', '');
  const year = start !== null && Math.abs(start - now) > 300 * DAY ? `, ${format(start, { year: 'numeric' })}` : '';
  const short = (ms: number) => whole(
    language === 'es'
      ? capital(`${part(ms, { weekday: 'short' })} ${part(ms, { day: 'numeric' })} ${part(ms, { month: 'short' })}`)
      : format(ms, { weekday: 'short', month: 'short', day: 'numeric' }),
  );
  const long = (ms: number) =>
    language === 'es'
      ? capital(`${part(ms, { weekday: 'long' })} ${part(ms, { day: 'numeric' })} de ${part(ms, { month: 'long' })}`)
      : format(ms, { weekday: 'long', month: 'long', day: 'numeric' });
  // A party that ends at 2 AM is still one day; a fair of a weekend is not.
  const span = start !== null && end !== null && facts.timed ? spanOf(start, end, timeZone) : null;
  const dayOf = (ms: number, zone: string, options: Intl.DateTimeFormatOptions) =>
    whole(new Intl.DateTimeFormat(locale, { timeZone: zone, month: 'short', day: 'numeric', ...options }).format(ms).replaceAll('.', ''));
  // "Sat, Jan 16 – Sun, Jan 17", and without the days of the week when it is longer.
  const named: Intl.DateTimeFormatOptions = span && span.last - start! < 6 * DAY ? { weekday: 'short' } : {};
  const days = span ? `${capital(dayOf(start!, timeZone, named))} – ${dayOf(span.last, 'UTC', named)}` : '';
  const clock = (ms: number) =>
    new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
      .format(ms).replace(/\s/g, ' ').replace(language === 'en' ? ':00' : /$^/, '');
  const startTime = start !== null && facts.timed ? clock(start) : '';
  const finish = end !== null && facts.timed ? clock(end) : '';
  const oneHalf = startTime.slice(-2) === finish.slice(-2) && language === 'en';
  const time = whole(finish ? `${oneHalf ? startTime.slice(0, -3) : startTime} – ${finish}` : startTime);

  const price =
    facts.priceText ? facts.priceText
    : facts.price === null ? ''
    : facts.price === 0 ? (phrase.trim() ? words.free : words.entry)
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(facts.price).replace('.00', '');
  const free = ['free', 'gratis', 'free entry', 'entrada gratis'].includes(plain(phrase));
  return {
    title: facts.title || words.title,
    label: LABELS[facts.type][language === 'es' ? 1 : 0],
    city: facts.city,
    shortDate: start === null ? '' : days ? days + year : short(start) + year,
    longDate: start === null ? '' : days ? days + year : long(start) + year,
    weekday: start === null ? '' : part(start, { weekday: 'short' }),
    month: start === null ? '' : part(start, { month: 'short' }),
    day: start === null ? '' : part(start, { day: 'numeric' }),
    // Several days open at the same hours: they always go with the dates.
    startTime: span?.daily ? time : whole(startTime),
    time: span?.daily ? `${time} ${words.daily}` : time,
    venue: facts.venue,
    address: [facts.street, facts.city.length <= 20 ? whole(facts.city) : facts.city].filter(Boolean).join(', '),
    details: facts.details,
    badge: free && facts.price === 0 && !facts.priceText ? phrase.trim() : [price, phrase.trim()].filter(Boolean).join('\u00a0· '),
    scan: words.scan, made: words.made, when: words.when, where: words.where,
  };
}
