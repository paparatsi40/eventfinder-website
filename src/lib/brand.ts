// The look of EventFinder, in one place: the pages get it as CSS variables (see
// src/layouts/Base.astro), and the manifest, the icons, the maps and the flyer
// maker read it from here. A change of brand starts and ends in this file.
import type { EventType } from './event-types.ts';

export const COLORS = {
  yellow: '#FFD60A',
  ink: '#111111',
  paper: '#FBFAF7',
  white: '#FFFFFF',
  /** Secondary text. */
  muted: '#475467',
  /** Behind a featured event. */
  tint: '#FFF7CC',
  /** Thin lines and empty picture frames. */
  soft: '#E4E7EC',
  /** Keyboard focus. */
  focus: '#1D4ED8',
  error: '#B42318',
} as const;

export const FONTS = {
  display: { name: 'Anton', file: '/fonts/anton.woff2', fallback: 'Impact, sans-serif' },
  text: { name: 'Inter', file: '/fonts/inter.woff2', fallback: 'system-ui, sans-serif' },
} as const;

const SPACES = { 1: '.25rem', 2: '.5rem', 3: '.75rem', 4: '1rem', 5: '1.25rem', 6: '1.5rem', 8: '2rem', 10: '2.5rem', 12: '3rem', 16: '4rem' };
const SHAPES = { border: `2px solid ${COLORS.ink}`, radius: '.875rem', pill: '999px' };

interface TypeLook {
  background: string;
  ink: string;
  /** Lines of a 24 x 24 drawing. */
  icon: string;
  /** Later: the path of a photo, to use instead of the plain color on the home page. */
  photo?: string;
}

/** One color for each type, from the palettes of the flyer templates. */
export const TYPE_LOOKS: Record<EventType, TypeLook> = {
  'yard-sale': { background: '#FFD60A', ink: '#111111', icon: 'M12.5 3H20a1 1 0 0 1 1 1v7.5L11.5 21 3 12.5zM16.5 7.5h.01' },
  'farmers-market': { background: '#1B4332', ink: '#E9F5DB', icon: 'M12 8c-2-2-8-2-8 4 0 5 4 9 6 9 1 0 1-.5 2-.5s1 .5 2 .5c2 0 6-4 6-9 0-6-6-6-8-4zM12 8c0-3 1-5 4-5' },
  community: { background: '#1D4ED8', ink: '#FFFFFF', icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.300.700 3.500 2.500 3.500 5.500' },
  school: { background: '#C9D6F5', ink: '#1B2B5A', icon: 'M12 4 1.500 9.500 12 15l10.500-5.500zM6 12v5c3 2.500 9 2.500 12 0v-5M22 10v6' },
  church: { background: '#2E2150', ink: '#E9C46A', icon: 'M12 2v6M9.500 4.500h5M5 21V13l7-5 7 5v8zM10 21v-4a2 2 0 0 1 4 0v4' },
  music: { background: '#14121F', ink: '#FF8A6B', icon: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  food: { background: '#B93A0B', ink: '#FFFFFF', icon: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-3 0-3-11 1.500-11V14z' },
  sports: { background: '#0A2540', ink: '#C6F432', icon: 'M8 3h8v7a4 4 0 0 1-8 0zM8 5H4c0 4 1.500 5 4 5M16 5h4c0 4-1.500 5-4 5M12 14v4M8 21h8M9.500 18h5' },
  arts: { background: '#E9F5DB', ink: '#1B4332', icon: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500-.700-1.500.300-2.500 1.500-2.500h2.500A3.500 3.500 0 0 0 21 12.500C21 7 17 3 12 3zM7.500 12h.01M10 7.500h.01M15 8h.01' },
  business: { background: '#D3183F', ink: '#FFFFFF', icon: 'M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-6h6v6' },
  festival: { background: '#A61E4D', ink: '#FFD43B', icon: 'M2 4c6 3 14 3 20 0M5 5.500l2 6 3-5M14 6.500l3 5 2-6M12 13v.01M6 17v.01M18 17v.01M12 20v.01' },
  other: { background: '#101828', ink: '#FFFFFF', icon: 'M4 5h16v16H4zM4 10h16M8 2.500v4M16 2.500v4' },
};

const block = (variables: [string, string][]) => variables.map(([name, value]) => `--${name}:${value}`).join(';');

/** Goes into every page. The fonts are preloaded, and "optional" never changes text already on screen. */
export const BRAND_CSS = [
  ...Object.values(FONTS).map(
    ({ name, file }) =>
      `@font-face{font-family:${name};src:url(${file}) format("woff2");font-weight:${name === 'Inter' ? '100 900' : '400'};font-display:optional}`,
  ),
  `:root{${block([
    ...Object.entries(COLORS),
    ...Object.entries(SHAPES),
    ...Object.entries(SPACES).map(([n, size]): [string, string] => [`space-${n}`, size]),
    ['font-display', `${FONTS.display.name}, ${FONTS.display.fallback}`],
    ['font-text', `${FONTS.text.name}, ${FONTS.text.fallback}`],
  ])}}`,
  ...Object.entries(TYPE_LOOKS).map(([type, look]) => `.type-${type}{background:${look.background};color:${look.ink}}`),
].join('');

/** The letters "EF" of Anton as outlines, 100 units to the em, so that the mark needs no font. */
export const EF = {
  width: 83.2,
  height: 85.9,
  E: 'M39.3 0L3.8 0L3.8-85.9L38.2-85.9L38.2-69.3L21.3-69.3L21.3-52.6L37.5-52.6L37.5-36.4L21.3-36.4L21.3-16.7L39.3-16.7Z',
  F: 'M62.3 0L45 0L45-85.9L79.3-85.9L79.3-69.2L62.3-69.2L62.3-55.5L78.5-55.5L78.5-39L62.3-39Z',
};

/** A round stamp inside a square of the given size. */
function stamp(size: number, border: number, fontSize: number, degrees: number): string {
  const scale = fontSize / 100;
  const [x, y] = [(size - EF.width * scale) / 2, (size + EF.height * scale) / 2];
  return (
    `<g transform="rotate(${degrees} ${size / 2} ${size / 2})">` +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${(size - border) / 2}" fill="${COLORS.yellow}" stroke="${COLORS.ink}" stroke-width="${border}"/>` +
    `<path transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale})" fill="${COLORS.ink}" d="${EF.E}${EF.F}"/></g>`
  );
}

export const MARK = stamp(192, 15, 96, -8);
/** For 16 px: straight, with a thin border and large letters. */
export const SMALL_MARK = stamp(16, 1, 11.2, 0);
