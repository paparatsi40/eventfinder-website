// Installing the website, its copy without connection, and the bar of the installed app.
// The pieces are in src/layouts/Base.astro and src/components/Install.astro.
import { pageLang } from '../i18n/index.ts';
import { countVisit, deviceOf, isSafari } from './devices.ts';
import { SERVICE_WORKER_ENABLED } from './site.ts';
import { el } from './ui.ts';

/** Chrome, Edge and others. It is not in the types of TypeScript. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
declare global {
  interface Window {
    /** Left by the script in the head of the page, which is there before the browser says it. */
    installPrompt?: InstallPrompt | null;
  }
}

/** "done" when the steps for iPhone were shown on their own, or closed. */
const SEEN = 'install-seen';
const VISITS = 'visits';
/** The steps come out on their own once the page has been there for this long. */
const CALM_MS = 1500;

const device = deviceOf(navigator.userAgent, navigator.maxTouchPoints);
const safari = isSafari(navigator.userAgent);
const installed = () => document.documentElement.classList.contains('standalone');

type Step = 'choose' | 'steps' | 'safari';

function show(step: Step, asked: boolean): void {
  const sheet = el<HTMLDialogElement>('install');
  for (const part of sheet.querySelectorAll<HTMLElement>('[data-step]')) part.hidden = part.dataset.step !== step;
  sheet.setAttribute('aria-labelledby', `install-${step}`);
  el('install-now').hidden = !window.installPrompt;
  el('install-manual').hidden = Boolean(window.installPrompt) || device !== 'android';
  if (sheet.open) return;
  // On its own, it does not take the page away from the person.
  if (asked) sheet.showModal();
  else sheet.open = true;
}

const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Without storage, the steps never come out on their own.
  }
};

/** Only in Safari of iPhone and iPad, on the second visit, and once. */
function showOnSecondVisit(): void {
  try {
    if (localStorage.getItem(SEEN)) return;
    const { visits, saved } = countVisit(localStorage.getItem(VISITS), Date.now());
    localStorage.setItem(VISITS, saved);
    if (visits < 2 || document.querySelector('.form:not(#report-form)')) return; // Not while somebody fills something in.
  } catch {
    return;
  }
  setTimeout(() => {
    if (el<HTMLDialogElement>('install').open) return;
    remember(SEEN, '1');
    localStorage.removeItem(VISITS);
    show('steps', false);
  }, CALM_MS);
}

async function installNow(): Promise<void> {
  const prompt = window.installPrompt;
  if (!prompt) return;
  window.installPrompt = null; // It works once. The browser gives another one later.
  el<HTMLDialogElement>('install').close();
  showLinks();
  await prompt.prompt();
}

/** The link at the foot of the page is there only when it does something. */
function showLinks(): void {
  el('install-link').hidden = installed() || !(window.installPrompt || device === 'apple');
}

function ask(): void {
  if (device === 'apple') show(safari ? 'steps' : 'safari', true);
  else if (device === 'desktop' && window.installPrompt) void installNow();
  else show('choose', true);
}

async function copyLink(): Promise<void> {
  const said = el('install-copied');
  try {
    await navigator.clipboard.writeText(location.href);
    said.textContent = said.dataset.done!;
  } catch {
    said.textContent = location.href;
  }
}

export function setUpInstall(): void {
  const sheet = el<HTMLDialogElement>('install');
  for (const link of document.querySelectorAll<HTMLElement>('[data-app]')) {
    link.addEventListener('click', (event) => {
      // On a computer without anything to install, it goes to Google Play.
      if (device === 'desktop' && !window.installPrompt) return;
      event.preventDefault();
      show(device !== 'apple' ? 'choose' : safari ? 'steps' : 'safari', true);
    });
  }
  el('install-link').addEventListener('click', ask);
  el('install-now').addEventListener('click', () => void installNow());
  el('install-copy').addEventListener('click', () => void copyLink());
  sheet.addEventListener('click', (event) => {
    // The backdrop counts as the dialog.
    if (event.target === sheet || (event.target as HTMLElement).closest('[data-close]')) sheet.close();
  });
  sheet.addEventListener('close', () => device === 'apple' && remember(SEEN, '1'));
  addEventListener('installable', showLinks);
  addEventListener('appinstalled', () => {
    window.installPrompt = null;
    if (sheet.open) sheet.close();
    showLinks();
  });
  showLinks();
  if (device === 'apple' && safari && !installed()) showOnSecondVisit();
}

/** There is no bar of the browser in the installed app. */
export function setUpBack(): void {
  document.getElementById('go-back')?.addEventListener('click', () => {
    // Opened from a shortcut or a link, there is nothing behind.
    if (history.length > 1) history.back();
    else location.assign(el<HTMLAnchorElement>('go-home').href);
  });
}

export function setUpOffline(): void {
  const note = document.getElementById('no-connection');
  const tell = (connected: boolean) => note && (note.hidden = connected);
  // The browser may say that there is a network that leads nowhere.
  tell(navigator.onLine && document.documentElement.dataset.copy === undefined);
  addEventListener('online', () => tell(true));
  addEventListener('offline', () => tell(false));
  if (!SERVICE_WORKER_ENABLED || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const start = async () => {
    try {
      await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      (await navigator.serviceWorker.ready).active?.postMessage({ keep: pageLang() });
    } catch (error) {
      console.warn('The website will not open without a connection', error);
    }
  };
  if (document.readyState === 'complete') void start();
  else addEventListener('load', () => void start(), { once: true });
}
