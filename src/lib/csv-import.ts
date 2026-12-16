// Reads the CSV of curated events. No DOM and no Firebase here.
import { validateEvent, type EventInput } from './event-input.ts';
import { safeUrl, type SiteEvent } from './events.ts';
import { COUNTRIES, countryName, isActive, isCountry } from './countries.ts';
import type { Coords } from './geocode.ts';
import { slugBase, TIMEZONES } from './places.ts';

export const CSV_HEADERS = [
  'title', 'description', 'eventType', 'date', 'start_time', 'end_time', 'city', 'state', 'venue', 'address', 'price',
  'image_url', 'external_url',
] as const;
/** May be left out of the file. Without a country, it is the US; without a time zone, the one of the place. */
const OPTIONAL_HEADERS = ['country', 'postal_code', 'timezone', 'latitude', 'longitude'] as const;

/** event_type and eventType are the same column. */
const columnKey = (name: string) => name.trim().toLowerCase().replaceAll('_', '');

/** Coordinates of a row: null when empty, undefined when wrong, such as with the minus sign lost. */
function csvCoords(latitude: string, longitude: string, country: string): Coords | null | undefined {
  if (!latitude && !longitude) return null;
  const [lat, lng] = [latitude, longitude].map((x) => (/^-?\d+(\.\d+)?$/.test(x) ? Number(x) : NaN));
  const [south, west, north, east] = COUNTRIES[isCountry(country) ? country : 'US'].box;
  return lat >= south && lat <= north && lng >= west && lng <= east ? { lat, lng } : undefined;
}

const MAX_ROWS = 200;

/** RFC 4180: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.some((x) => x.trim())) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (src[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') endField();
    else if (ch === '\n') endRow();
    else field += ch;
  }
  if (quoted) throw new Error('A quoted field is never closed.');
  endRow();
  return rows;
}

/** 2026-12-20, or 12/20/2026 as Excel rewrites it. */
function csvDate(value: string): string {
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : value;
}

/** 19:00, 7:00 PM or 19:00:00. */
function csvTime(value: string): string {
  const m = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?$/i);
  if (!m) return value;
  let hour = Number(m[1]);
  if (m[3]) {
    if (hour < 1 || hour > 12) return value;
    hour = (hour % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0);
  }
  return `${String(hour).padStart(2, '0')}:${m[2]}`;
}

/** "MX", "mx" or "Mexico". */
function csvCountry(value: string): string {
  const code = value.toUpperCase();
  if (!value || isCountry(code)) return code || 'US';
  const same = (c: string) => ['en', 'es'].some((l) => slugBase(countryName(c, l)) === slugBase(value));
  return Object.keys(COUNTRIES).find(same) ?? value;
}

/** "Central" or America/Chicago. */
function csvTimezone(value: string): string {
  const found = Object.entries(TIMEZONES).find(([id, name]) => [id, name].some((x) => x.toLowerCase() === value.toLowerCase()));
  return found?.[0] ?? value;
}

export interface ImportRow {
  /** Position of the event in the file; the header is row 1. */
  line: number;
  title: string;
  errors: string[];
  duplicate: boolean;
  value: EventInput | null;
  /** Given in the file: no need to look the address up. */
  coords: Coords | null;
  imageUrl: string;
  externalUrl: string | null;
}

export const duplicateKey = (title: string, startAt: number | null, citySlug: string | null) =>
  `${title.trim().toLowerCase()}|${startAt}|${citySlug}`;

/** Throws when the file as a whole is unusable; row problems go in each row. */
export function readImport(text: string, existing: SiteEvent[], now: number): ImportRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('The file is empty.');
  const names = header.map(columnKey);
  const missing = CSV_HEADERS.filter((h) => !names.includes(columnKey(h)));
  if (missing.length > 0) throw new Error(`Missing columns: ${missing.join(', ')}.`);
  if (rows.length === 0) throw new Error('The file has no events.');
  if (rows.length > MAX_ROWS) throw new Error(`Import at most ${MAX_ROWS} events at a time.`);

  const seen = new Set(existing.map((e) => duplicateKey(e.title, e.startAt, e.citySlug)));
  return rows.map((cells, i) => {
    const get = (name: (typeof CSV_HEADERS)[number] | (typeof OPTIONAL_HEADERS)[number]) =>
      (cells[names.indexOf(columnKey(name))] ?? '').trim();
    const country = csvCountry(get('country'));
    const { errors, value } = validateEvent(
      {
        title: get('title'),
        description: get('description'),
        eventType: slugBase(get('eventType')),
        date: csvDate(get('date')),
        startTime: csvTime(get('start_time')),
        endTime: csvTime(get('end_time')),
        country,
        city: get('city'),
        state: get('state'),
        postalCode: get('postal_code'),
        timezone: csvTimezone(get('timezone')),
        venueName: get('venue'),
        address: get('address'),
        price: get('price'),
      },
      now,
    );
    if (cells.length > header.length) errors.push('Too many columns: put quotes around text that has commas.');
    const imageUrl = get('image_url') ? safeUrl(get('image_url'), true) : '';
    if (imageUrl === null) errors.push('image_url must start with https://.');
    const externalUrl = get('external_url') ? safeUrl(get('external_url')) : null;
    if (get('external_url') && (externalUrl === null || externalUrl.length > 2048)) {
      errors.push('external_url must be a web address.');
    }
    const coords = csvCoords(get('latitude'), get('longitude'), country);
    if (coords === undefined) {
      const where = isActive(country) && country !== 'US' ? countryName(country, 'en') : 'the US';
      errors.push(`latitude and longitude must be a place in ${where}, such as 32.7761 and -115.5807, or both empty.`);
    }
    const key = value && duplicateKey(value.title, value.startAt, value.citySlug);
    const duplicate = key !== null && seen.has(key);
    if (key !== null) seen.add(key);
    return { line: i + 2, title: get('title'), errors, duplicate, value, coords: coords ?? null, imageUrl: imageUrl ?? '', externalUrl };
  });
}
