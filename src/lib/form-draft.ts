// What somebody wrote in the form to post an event, kept in this browser until it is published:
// going to the flyer maker and back, or loading the page again, loses nothing. Only for a new event.
import type { Location } from './geocode.ts';

/** The fields of the form that are kept, by their name. The picture is a file, and is not. */
export const DRAFT_FIELDS = [
  'title', 'description', 'eventType', 'date', 'endDate', 'startTime', 'endTime', 'country', 'city', 'state', 'postalCode',
  'timezone', 'venueName', 'address', 'price',
] as const;

export interface FormDraft {
  at: number;
  fields: Record<string, string>;
  paid: boolean;
  removeImage: boolean;
  /** The person chose the time zone for this place. */
  ownZone: boolean;
  /** Where the pin is, and the place as it was typed when it was put there. */
  spot: { key: string; location: Location } | null;
}

export const FORM_DRAFT_KEY = 'post-draft';
/** After this long it is not used any more. */
export const KEEP_MS = 7 * 86_400_000;

const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function spotOf(value: unknown): FormDraft['spot'] {
  const { key, location } = (value ?? {}) as { key?: unknown; location?: { coords?: { lat?: unknown; lng?: unknown } | null; approximate?: unknown } };
  if (typeof key !== 'string' || !location) return null;
  const at = location.coords;
  if (at !== null && !(at && isNumber(at.lat) && isNumber(at.lng) && Math.abs(at.lat) <= 90 && Math.abs(at.lng) <= 180)) return null;
  return { key, location: { coords: at && { lat: at.lat as number, lng: at.lng as number }, approximate: location.approximate === true } };
}

/** The draft as it was saved, or null when there is none, it is too old or it is something else. */
export function parseFormDraft(saved: string | null, now: number): FormDraft | null {
  try {
    const draft = JSON.parse(saved ?? 'null') as Partial<FormDraft> | null;
    if (!draft || !isNumber(draft.at) || !(now - draft.at < KEEP_MS) || draft.at > now + 60_000) return null;
    const fields = Object.fromEntries(DRAFT_FIELDS.map((name) => [name, typeof draft.fields?.[name] === 'string' ? draft.fields[name] : '']));
    return {
      at: draft.at, fields, paid: draft.paid === true, removeImage: draft.removeImage === true, ownZone: draft.ownZone === true,
      spot: spotOf(draft.spot),
    };
  } catch {
    return null;
  }
}

/** Whether there is something worth keeping. */
export const hasText = (fields: Record<string, string>): boolean =>
  ['title', 'description', 'date', 'startTime', 'venueName', 'address', 'price'].some((name) => (fields[name] ?? '').trim() !== '');

/** An old draft is taken away when the form is opened. */
export function readFormDraft(now = Date.now()): FormDraft | null {
  try {
    const draft = parseFormDraft(localStorage.getItem(FORM_DRAFT_KEY), now);
    if (!draft) localStorage.removeItem(FORM_DRAFT_KEY);
    return draft;
  } catch {
    return null; // Without storage there is no draft.
  }
}

export function writeFormDraft(draft: Omit<FormDraft, 'at'>, now = Date.now()): void {
  try {
    localStorage.setItem(FORM_DRAFT_KEY, JSON.stringify({ ...draft, at: now }));
  } catch {
    // Without storage, or without room in it, there is no draft.
  }
}

export function dropFormDraft(): void {
  try {
    localStorage.removeItem(FORM_DRAFT_KEY);
  } catch {
    // There was none.
  }
}
