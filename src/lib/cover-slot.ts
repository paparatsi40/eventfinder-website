// The flyer of an event without a picture, on a page that gets the event from the database. Its code
// is loaded only then; the place has its size from the start, so nothing moves.
import type { CoverFacts } from './flyer/cover.ts';
import { pageLang } from '../i18n/index.ts';
import type { SiteEvent } from './events.ts';

const fill = async (slot: HTMLElement, draw: (m: typeof import('./flyer/cover.ts')) => string) => {
  try {
    // Every text of the event is escaped in src/lib/flyer/svg.ts.
    slot.innerHTML = draw(await import('./flyer/cover.ts'));
  } catch {
    // The card says the same without it.
  }
};

export const fillCover = (slot: HTMLElement, e: CoverFacts) => fill(slot, (m) => m.coverSvg(e));
export const fillFlyer = (slot: HTMLElement, e: SiteEvent) => fill(slot, (m) => m.flyerSvg(e, pageLang(), Date.now()));
