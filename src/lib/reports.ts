// Reports of events. This file has no Firebase and no DOM: the pages of events load
// the rest only when somebody sends a report.

/** The rules of Firestore have the same list. */
export const REASONS = ['inappropriate', 'scam', 'wrong', 'duplicate', 'other'] as const;
export type Reason = (typeof REASONS)[number];
/** What the automatic check looks for: functions/moderation.js in the repository of the app. */
export const CAUSES = ['insult', 'sexual', 'scam', 'link', 'limit'] as const;
export type Cause = (typeof CAUSES)[number];
/** The limit of the rules. */
export const MAX_COMMENT = 500;
/** From the day a report is resolved. The privacy policy says it too. */
export const KEEP_DAYS = 90;

const KEY = 'reports';
const PAUSE_MS = 60_000;

interface Sent {
  /** Events already reported from this browser. */
  events: string[];
  last: number;
}

function sent(): Sent {
  try {
    const { events, last } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Sent>;
    return { events: Array.isArray(events) ? events : [], last: typeof last === 'number' ? last : 0 };
  } catch {
    return { events: [], last: 0 };
  }
}

/**
 * A brake for hurried hands, not a lock: it is only in this browser, so another one, a private
 * window or a program can send more. The rules check what each report says, not how many there are.
 */
export function mayReport(event: string, now = Date.now()): 'yes' | 'already' | 'wait' {
  const { events, last } = sent();
  if (events.includes(event)) return 'already';
  return now >= last && now - last < PAUSE_MS ? 'wait' : 'yes';
}

export function rememberReport(event: string, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ events: [...sent().events, event].slice(-200), last: now }));
  } catch {
    // Without storage there is no brake.
  }
}
