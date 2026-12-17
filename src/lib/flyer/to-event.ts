// What was typed for a flyer, as the form to post an event asks for it. No DOM here.
import { ACTIVE_COUNTRIES, countryName, type CountryCode } from '../countries.ts';
import { regionOf } from '../regions.ts';

/** "El Centro, CA" or "Mexicali, BC, México". Without a region that is known, the form asks for it. */
export function placeOf(text: string, likely: CountryCode): { city: string; state: string; country: CountryCode } {
  const [city, ...rest] = text.split(',').map((x) => x.trim());
  const same = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' }) === 0;
  const named = ACTIVE_COUNTRIES.find((c) => rest.some((x) => ['en', 'es'].some((l) => same(x, countryName(c, l)))));
  for (const country of named ? [named] : [likely, 'US' as const, ...ACTIVE_COUNTRIES]) {
    const state = rest.map((x) => regionOf(country, x)).find(Boolean);
    if (state) return { city, state, country };
  }
  return { city, state: '', country: named ?? likely };
}

/** The fields of the form with the same text; the place and the price are apart. */
export function fieldsOf(details: Record<string, string>): Record<string, string> {
  const get = (name: string) => (details[name] ?? '').trim();
  return {
    title: get('title'), description: get('details'), eventType: get('type'), date: get('date'), startTime: get('start'), endTime: get('end'),
    venueName: get('venue'), address: get('street'),
  };
}

/** Empty: it is free, or nothing was said. */
export const priceOf = (details: Record<string, string>): string => {
  const price = (details.price ?? '').trim();
  return /^\$?\s?0*([.,]0+)?$|^(free|gratis)$/i.test(price) ? '' : price;
};
