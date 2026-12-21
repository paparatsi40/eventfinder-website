// Counts how the website is used, without cookies and without knowing who: src/lib/stats.ts says what.
// What is counted waits in the tab and goes together: once when the visit starts, and again when the
// person leaves. A sending that fails is not tried again, here or in the service worker.
import { pageLang } from '../i18n/index.ts';
import { deviceOf } from './devices.ts';
import { firebaseConfig } from './firebase-config.ts';
import { SITE_URL } from './site.ts';
import {
  add, commitBody, dayOf, emptyQueue, isCounter, isEmpty, MAX_WRITES, mayCount, readQueue, takeBatch, visitCounters,
  type Browser, type Counter, type Queue,
} from './stats.ts';

const EMULATORS = import.meta.env?.PUBLIC_USE_EMULATORS === '1';
const HOST = EMULATORS ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
const DATABASE = `projects/${EMULATORS ? 'demo-eventfinder' : firebaseConfig.projectId}/databases/(default)`;

// In the tab: what waits, that the visit was counted, and how many documents it wrote.
const QUEUE = 'count-queue';
const VISIT = 'count-visit';
const SENT = 'count-sent';
// In the browser. Only a date: the day when it was last counted as a visitor.
const DAY = 'count-day';
/** The installed website of an iPhone was opened before. */
const OPENED = 'count-installed';
/** An administrator chose "Don't count my visits" here. */
const OFF = 'count-off';
/** An administrator is signed in here. */
const ADMIN = 'count-admin';

/** The first page says what it is before the visit goes. */
const FIRST_MS = 2000;
/** A click on a link of the website, this long ago, means that the person is not leaving. */
const STAYING_MS = 3000;

const browser = (): Browser => ({
  agent: navigator.userAgent,
  touchPoints: navigator.maxTouchPoints,
  doNotTrack: navigator.doNotTrack ?? (window as { doNotTrack?: string }).doNotTrack,
  globalPrivacyControl: (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl,
  webdriver: navigator.webdriver,
});

/** Only the real website counts, not a copy of it somewhere else. */
const isSite = () => EMULATORS || location.hostname === new URL(SITE_URL).hostname;

function counting(): boolean {
  try {
    return isSite() && mayCount(browser()) && !localStorage.getItem(OFF) && !localStorage.getItem(ADMIN);
  } catch {
    return false; // Without storage, every page would be a visit.
  }
}

const queued = (): Queue => readQueue(sessionStorage.getItem(QUEUE));
const keep = (queue: Queue) => (isEmpty(queue) ? sessionStorage.removeItem(QUEUE) : sessionStorage.setItem(QUEUE, JSON.stringify(queue)));

/** Adds one to a counter, and to a city when a page of a city was seen. */
export function count(name: Counter, city?: string): void {
  try {
    if (counting()) keep(add(queued(), name, city));
  } catch {
    // Not counted.
  }
}

function send(): void {
  try {
    if (!counting()) return sessionStorage.removeItem(QUEUE);
    for (;;) {
      const sent = Number(sessionStorage.getItem(SENT)) || 0;
      const batch = takeBatch(queued(), MAX_WRITES - sent);
      if (!batch) break;
      keep(batch.left);
      sessionStorage.setItem(SENT, String(sent + batch.writes));
      void fetch(`${HOST}/v1/${DATABASE}/documents:commit`, {
        method: 'POST',
        body: JSON.stringify(commitBody(DATABASE, dayOf(Date.now()), batch)),
        keepalive: true, // It goes on while the page closes.
        credentials: 'omit',
        cache: 'no-store',
      }).catch(() => undefined);
    }
    // The visit wrote all it may.
    if ((Number(sessionStorage.getItem(SENT)) || 0) >= MAX_WRITES) sessionStorage.removeItem(QUEUE);
  } catch {
    // Not counted.
  }
}

function startVisit(): void {
  const today = dayOf(Date.now());
  if (sessionStorage.getItem(VISIT)) return;
  sessionStorage.setItem(VISIT, '1');
  const installed = document.documentElement.classList.contains('standalone');
  const newToday = localStorage.getItem(DAY) !== today;
  if (newToday) localStorage.setItem(DAY, today);
  let queue = queued();
  for (const name of visitCounters(browser(), installed, pageLang(), newToday)) queue = add(queue, name);
  // An iPhone does not say when the website is installed: its first opening does.
  if (installed && deviceOf(navigator.userAgent, navigator.maxTouchPoints) === 'apple' && !localStorage.getItem(OPENED)) {
    localStorage.setItem(OPENED, '1');
    queue = add(queue, 'installs');
  }
  keep(queue);
}

/** Once in each page. */
export function setUpCounting(): void {
  let staying = 0;
  try {
    if (!counting()) return sessionStorage.removeItem(QUEUE);
    startVisit();
  } catch {
    return;
  }
  document.addEventListener('click', (event) => {
    const target = event.target as Element;
    const named = target.closest<HTMLElement>('[data-count]')?.dataset.count;
    if (named && isCounter(named)) count(named);
    if (target.closest('[data-app]')) count('getApp');
    const link = target.closest('a');
    if (link && link.origin === location.origin && link.target !== '_blank' && !link.hasAttribute('download')) staying = Date.now();
  });
  addEventListener('submit', () => (staying = Date.now()));
  addEventListener('appinstalled', () => {
    count('installs');
    send();
  });
  // The visit goes once the first page has said what it is; the rest, when the person leaves.
  if (queued().counts.visits) setTimeout(send, FIRST_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && Date.now() - staying > STAYING_MS) send();
  });
}

// ---------- administrators are not counted

/** Called when the role of who signed in is known, and when nobody is signed in. */
export function countAdmin(is: boolean): void {
  try {
    if (is) localStorage.setItem(ADMIN, '1');
    else localStorage.removeItem(ADMIN);
    if (is) keep(emptyQueue());
  } catch {
    // It stays as it was.
  }
}

export const isOff = (): boolean => {
  try {
    return localStorage.getItem(OFF) !== null;
  } catch {
    return false;
  }
};

/** "Don't count my visits": it stays in this browser, also after signing out. */
export function setOff(off: boolean): void {
  if (off) localStorage.setItem(OFF, '1');
  else localStorage.removeItem(OFF);
}
