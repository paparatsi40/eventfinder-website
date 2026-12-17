// Local dates and times, and the events that last several days. No DOM here.

export const DAY = 86_400_000;

/** Local date and time in a time zone. */
export function toLocal(ms: number, timeZone: string): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** UTC midnight of a calendar day, or null when the day does not exist. */
export function dayUtc(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date) ? ms : null;
}

/** The calendar day of a UTC midnight, or the one some days later. */
export const dayText = (utc: number, later = 0): string => new Date(utc + later * DAY).toISOString().slice(0, 10);

/** The instant of a local time, or null when it does not exist (spring clock change). */
export function zonedToUtc(date: string, time: string, timeZone: string): number | null {
  const day = dayUtc(date);
  if (day === null || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wanted = Date.parse(`${date}T${time}:00Z`);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const local = toLocal(guess, timeZone);
    guess += wanted - Date.parse(`${local.date}T${local.time}:00Z`);
  }
  const check = toLocal(guess, timeZone);
  return check.date === date && check.time === time ? guess : null;
}

// ---------- events of several days
// Only the first opening (startAt) and the last closing (endAt) are saved. The clock tells the rest:
//   Dec 11, 17:00 to Jan 6, 23:00   open every day from 17:00 to 23:00
//   Dec 11, 20:00 to Dec 14, 02:00  open three nights, from 20:00 to 02:00
//   Dec 11, 18:00 to Dec 13, 14:00  it never closes: every day until 14:00 would be 20 hours

export interface Span {
  /** The last day it opens, at UTC midnight. */
  last: number;
  /** It opens and closes every day at the same time. Otherwise, it goes on from the start to the end. */
  daily: boolean;
}

/** Longer than this after midnight, it is not one night. */
const NIGHT = 12 * 60;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** "20:00 to 02:00" is one night. */
const isNight = (from: string, to: string) => to <= from && minutes(to) + 24 * 60 - minutes(from) <= NIGHT;

/**
 * The day when it ends. Without a last day, an end that is not later than the start is of the next
 * day. With one, it opens that day too, so a night ends on the day after.
 */
export function endDay(date: string, lastDay: string, from: string, to: string): string {
  const several = lastDay > date;
  const after = several ? isNight(from, to) : to <= from;
  return dayText(dayUtc(several ? lastDay : date)!, after ? 1 : 0);
}

/** Null when it is of one day, or of one night. */
export function spanOf(startAt: number, endAt: number, timeZone: string): Span | null {
  if (endAt - startAt < 0.8 * DAY) return null;
  const [from, to] = [toLocal(startAt, timeZone), toLocal(endAt, timeZone)];
  const [first, end] = [dayUtc(from.date)!, dayUtc(to.date)!];
  const night = isNight(from.time, to.time);
  const daily = night || to.time > from.time;
  const last = night ? end - DAY : end;
  return last <= first || (!daily && last - first === DAY) ? null : { last, daily };
}

/** When it opens next, or opened if it is open now. Null when that time does not exist that day. */
export function nextOpening(startAt: number, endAt: number, timeZone: string, now: number): number | null {
  const [from, to] = [toLocal(startAt, timeZone), toLocal(endAt, timeZone)];
  const today = dayUtc(toLocal(now, timeZone).date)!;
  for (const later of [-1, 0, 1]) {
    const day = dayText(today, later);
    const closes = zonedToUtc(to.time > from.time ? day : dayText(today, later + 1), to.time, timeZone);
    if (closes !== null && closes > now) return zonedToUtc(day, from.time, timeZone);
  }
  return null;
}
