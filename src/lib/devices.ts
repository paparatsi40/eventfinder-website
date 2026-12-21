// Which device and browser this is, as far as installing the website goes. No DOM here.
export type Device = 'apple' | 'android' | 'desktop';

/** iPads introduce themselves as Macs, but Macs have no touch screen. */
export const deviceOf = (agent: string, touchPoints: number): Device =>
  /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1) ? 'apple' : /Android/.test(agent) ? 'android' : 'desktop';

/** Other browsers of iPhone and iPad, and the apps that open links inside themselves. */
const NOT_SAFARI =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|OPX\/|DuckDuckGo|Ddg\/|GSA\/|YaBrowser|Brave|FBAN|FBAV|FB_IAB|Instagram|Threads|Barcelona|Line\/|Twitter|LinkedInApp|Snapchat|Pinterest|TikTok|musical_ly|Bytedance|WhatsApp|MicroMessenger|Telegram/i;

export type InApp = 'facebook' | 'instagram' | 'tiktok' | 'whatsapp' | 'other';

/**
 * The app that shows the page inside itself, or null in a browser. The installed website is not inside
 * another app, although on iPhone it has the same name as one. Chrome, Firefox and Edge are browsers.
 * It uses nothing from outside: src/layouts/Base.astro writes it in every page, to run before the page is drawn.
 */
export function inAppOf(agent: string, installed = false): InApp | null {
  if (installed) return null;
  // Apps that say their name.
  const apps: [InApp, RegExp][] = [
    ['instagram', /Instagram/i],
    ['facebook', /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/],
    ['tiktok', /TikTok|musical_ly|Bytedance|trill_/i],
    ['whatsapp', /WhatsApp/i],
    ['other', /Threads|Barcelona|Line\/|Twitter|LinkedInApp|Snapchat|Pinterest|MicroMessenger|KAKAOTALK|GSA\//i],
  ];
  const named = apps.find(([, sign]) => sign.test(agent))?.[0];
  if (named) return named;
  // Android says "wv" for a page inside an app. On iPhone, only browsers say "Safari".
  if (/Android/.test(agent)) return /; wv\)/.test(agent) ? 'other' : null;
  return /iPhone|iPad|iPod/.test(agent) && !/Safari\//.test(agent) ? 'other' : null;
}

/** On iPhone and iPad. A page inside an app has no "Version" or no "Safari" in its name. */
export const isSafari = (agent: string): boolean => /Version\/[\d.]+.* Safari\//.test(agent) && !NOT_SAFARI.test(agent);

/** A visit ends after this long without opening a page. */
const VISIT_MS = 30 * 60_000;

/** How many visits there have been, with this one. "saved" is what the last page left: "2:1797533280000". */
export function countVisit(saved: string | null, now: number): { visits: number; saved: string } {
  const [n, last] = (saved ?? '').split(':').map(Number);
  const before = Number.isInteger(n) && n > 0 && Number.isFinite(last) ? n : 0;
  const visits = before > 0 && now - last < VISIT_MS && now >= last ? before : before + 1;
  return { visits, saved: `${visits}:${now}` };
}

/**
 * The screens of iPhone and iPad, in CSS pixels, with their density. iOS shows a picture of
 * exactly this size while the installed website opens, and a blank screen without it.
 * https://developer.apple.com/design/human-interface-guidelines/layout#Specifications
 */
const IPHONES = [
  [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3],
  [393, 852, 3], [430, 932, 3], [402, 874, 3], [420, 912, 3], [440, 956, 3],
];
const IPADS = [
  [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2],
  [1032, 1376, 2],
];

export interface Startup {
  /** "1170x2532" */
  size: string;
  width: number;
  height: number;
  media: string;
}

const startup = ([w, h, density]: number[], landscape: boolean): Startup => {
  const [width, height] = (landscape ? [h, w] : [w, h]).map((n) => n * density);
  const media = `(device-width:${w}px) and (device-height:${h}px) and (-webkit-device-pixel-ratio:${density}) and (orientation:${landscape ? 'landscape' : 'portrait'})`;
  return { size: `${width}x${height}`, width, height, media };
};

export const STARTUPS: Startup[] = [
  ...[...IPHONES, ...IPADS].map((x) => startup(x, false)),
  ...IPADS.map((x) => startup(x, true)),
];
