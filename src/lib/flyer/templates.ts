// The ten templates. Each one is defined once, for a page 540 wide of any
// height: a block at the top with the title, and another at the bottom. The
// title takes the largest size that fits between them.
import { TYPE_LOOKS } from '../brand.ts';
import type { EventType } from '../event-types.ts';
import { mark } from '../events.ts';
import { pattern, patternColor, type Background } from './backgrounds.ts';
import type { Content } from './content.ts';
import type { Fit, Framing } from './framing.ts';
import {
  beside, box, centered, column, ends, icon, picture, qrCode, rounded, rule, signature, space, text, title, WIDTH,
  type Block, type Drawn, type Pen, type TextStyle,
} from './layout.ts';

export interface Palette {
  name: string;
  /** Behind the text, the text, and the secondary text. */
  back: string;
  ink: string;
  soft: string;
  /** The strong color, and the text on it. */
  accent: string;
  onAccent: string;
  /** A second surface: the frame, the band or the place of the photo. */
  panel: string;
}

export const FORMATS = {
  portrait: { name: 'Post', detail: '4:5', width: 1080, height: 1350 },
  square: { name: 'Square', detail: '1:1', width: 1080, height: 1080 },
  story: { name: 'Story', detail: '9:16', width: 1080, height: 1920 },
  letter: { name: 'Print', detail: 'Letter, PDF', width: 2550, height: 3300 },
} as const;
export type Format = keyof typeof FORMATS;

/** What a template gets to lay itself out. */
interface Sheet {
  c: Content;
  p: Palette;
  height: number;
  /** Size of the title, and how much everything else grows or shrinks. */
  size: number;
  k: number;
  /** Whether the sentence with the details is shown. */
  details: boolean;
  breakWords: boolean;
  cells: boolean[][] | null;
  image: ImageBitmap | null;
  /** Null when the whole picture is shown, over the background of the template. */
  framing: Framing | null;
  type: EventType;
  background: Background;
  story: boolean;
  square: boolean;
}

interface Layout {
  blocks: { block: Block; x: number; y: number }[];
  /** Free height between the blocks; negative when they do not fit. */
  room: number;
  /** Drawn before the blocks. */
  under(pen: Pen): void;
}

export interface Template {
  name: string;
  /** The letters of the title. The color is one of the palette. */
  face: Omit<TextStyle, 'size' | 'color'> & { color: 'ink' | 'accent' | 'onAccent' };
  /** Original size of the title. */
  title: number;
  /** It has a place for a picture: what it does with it when nobody chose. */
  photo?: { fit: Fit; framing: Framing };
  backgrounds: Background[];
  palettes: Palette[];
  /** Null when a word of the title is too wide at this size. */
  build(s: Sheet): Layout | null;
}

/** back, ink, soft, accent, onAccent, panel */
const palette = (name: string, ...[back, ink, soft, accent, onAccent, panel]: string[]): Palette => ({
  name, back, ink, soft, accent, onAccent, panel,
});

const inter = (size: number, weight: number, color: string, more: Partial<TextStyle> = {}): TextStyle => ({
  font: 'inter', size, weight, color, line: 1.2, ...more,
});

export const faceOf = ({ face }: Template, p: Palette, size: number): TextStyle => ({ ...face, size, color: p[face.color] });

/** Small words in capitals. */
const small = (size: number, color: string, spacing: number, more: Partial<TextStyle> = {}) =>
  inter(size, 800, color, { spacing, upper: true, ...more });

/** The background that was chosen, over a plain color. */
export function surface(pen: Pen, s: Pick<Sheet, 'p' | 'background' | 'height'>, x = 0, y = 0, w = WIDTH, h = s.height) {
  pen.ctx.fillStyle = s.p.back;
  pen.ctx.fillRect(x, y, w, h);
  pattern(pen.ctx, s.background, patternColor(s.p), x, y, w, h);
}

export function disc({ ctx }: Pen, x: number, y: number, radius: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Stories have the buttons of the app over their edges. */
const edge = (s: Sheet) => (s.story ? 62 : 0);

/** The code and its words. */
function scanBlock(s: Sheet, size: number, color: string, code: string, radius = 0, align: 'right' | 'center' = 'right'): Block | null {
  const qr = qrCode(s.cells, size * Math.max(0.85, s.k), code, radius);
  if (!qr) return null;
  const width = Math.max(qr.width, 100);
  const words = text(s.c.scan, inter(Math.max(11, 12 * s.k), 700, color, { align }), width, 2)!;
  return {
    width,
    height: qr.height + 5 + words.height,
    draw(pen, x, y) {
      qr.draw(pen, x + (width - qr.width) / (align === 'right' ? 1 : 2), y);
      words.draw(pen, x, y + qr.height + 5);
    },
  };
}

const made = (s: Sheet, color: string) => signature(s.c.made, Math.max(11, 12 * s.k), color);

const darkOf = (p: Palette) => (p.ink === '#FFFFFF' ? p.back : p.ink);

const joined = (...parts: string[]) => parts.filter(Boolean).join('\u00a0· ');

/** Two texts in a row, the second one against the right edge. */
function labels(left: Block | null, right: (width: number) => Block | null, width: number, at: 'top' | 'middle'): Block {
  const rest = width - (left ? left.width + 14 : 0);
  const other = right(rest);
  return ends(left, other && { ...other, width: rest }, width, at);
}

/** A block from the top and one from the bottom. */
function stacked(s: Sheet, top: Block | null, bottom: Block | null, x: number, from: number, to: number, under: Layout['under']): Layout {
  const [a, b] = [top?.height ?? 0, bottom?.height ?? 0];
  return {
    room: to - from - a - b - 14 * s.k,
    under,
    blocks: [...(top ? [{ block: top, x, y: from }] : []), ...(bottom ? [{ block: bottom, x, y: to - b }] : [])],
  };
}

const bold: Template = {
  face: { font: 'anton', color: 'ink', line: 0.96, spacing: 0.01, upper: true },
  name: 'Bold', title: 96, backgrounds: ['plain', 'dots', 'rays'],
  palettes: [
    palette('Yellow', '#FFD60A', '#111111', '#111111', '#111111', '#FFFFFF', '#FFFFFF'),
    palette('Orange', '#FF8A3D', '#111111', '#111111', '#111111', '#FFFFFF', '#FFFFFF'),
    palette('Mint', '#7BE0AD', '#111111', '#111111', '#111111', '#FFFFFF', '#FFFFFF'),
    palette('Black', '#111111', '#FFFFFF', '#FFFFFF', '#FFD60A', '#111111', '#FFFFFF'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 80;
    const heading = title(c.title, faceOf(bold, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const top = column(20 * k, [
      labels(
        box(text(c.label, small(14 * k, p.onAccent, 0.14), w * 0.5, 1), { fill: p.accent, padX: 14, padY: 8 * k, radius: 99 }),
        (rest) => text(c.city, small(14 * k, p.ink, 0.14, { align: 'right' }), rest, 2), w, 'middle',
      ),
      heading,
      column(6 * k, [
        text(c.shortDate, { font: 'anton', size: 46 * k, color: p.ink, line: 1.05, upper: true }, w, 1),
        text(c.time, inter(26 * k, 800, p.ink), w, 1),
      ]),
      column(12 * k, [
        rule(w, 4, p.ink),
        column(4 * k, [
          text(c.venue, inter(22 * k, 800, p.ink), w, 2),
          text(c.address, inter(17 * k, 500, p.ink), w, 2),
          s.details && text(c.details, inter(17 * k, 500, p.ink), w, 3),
        ]),
      ]),
    ]);
    const scan = scanBlock(s, 112, p.ink, darkOf(p));
    const left = w - (scan ? scan.width + 20 : 0);
    const stamp = box(
      text(c.badge, { font: 'anton', size: 34 * k, color: p.onAccent, line: 1.15, upper: true }, left - 46, 2),
      { fill: p.accent, padX: 18, padY: 7 * k, rotate: -4 },
    );
    const bottom = ends(column(18 * k, [stamp, made(s, p.ink)]), scan, w, 'bottom');
    return stacked(s, top, bottom, 40, 40 + edge(s), s.height - 40 - edge(s), (pen) => surface(pen, s));
  },
};

const night: Template = {
  face: { font: 'bebas', color: 'ink', line: 0.86, spacing: 0.01, upper: true },
  name: 'Night', title: 132, backgrounds: ['plain', 'rays', 'dots'],
  palettes: [
    palette('Orange', '#14121F', '#FFFFFF', '#D7D3EA', '#FF5C39', '#14121F', '#14121F'),
    palette('Violet', '#170F2E', '#FFFFFF', '#DCD3F5', '#A46BFF', '#170F2E', '#170F2E'),
    palette('Pink', '#1C0B1A', '#FFFFFF', '#F0D3E6', '#F0479A', '#1C0B1A', '#1C0B1A'),
    palette('Blue', '#071A2B', '#FFFFFF', '#CFE3F2', '#1E90D6', '#071A2B', '#071A2B'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 80;
    const heading = title(c.title, faceOf(night, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const top = column(0, [
      text(c.label, small(14 * k, p.ink, 0.18), w / 2 - 20, 2),
      space(s.square ? 24 * k : 72 * k),
      heading,
      s.details && c.details && space(16 * k),
      s.details && text(c.details, inter(19 * k, 500, p.soft), w, 3),
    ]);
    const scan = scanBlock(s, 108, p.soft, p.back, 6);
    const left = w - (scan ? scan.width + 20 : 0);
    const bottom = ends(
      column(9 * k, [
        text(joined(c.shortDate, c.startTime), { font: 'bebas', size: 52 * k, color: p.accent, line: 1, upper: true }, left, 2),
        text(c.venue, inter(20 * k, 800, p.ink), left, 2),
        text(c.address, inter(16 * k, 500, p.soft), left, 2),
        box(text(c.badge, inter(15 * k, 800, p.ink), left - 24, 2), { border: p.ink, padX: 12, padY: 7 * k, radius: 6 }),
        made(s, p.soft),
      ]),
      scan, w, 'bottom',
    );
    return stacked(s, top, bottom, 40, 40 + edge(s), s.height - 40 - edge(s), (pen) => {
      surface(pen, s);
      disc(pen, WIDTH - 60, 40 + edge(s) / 2, 210, p.accent);
    });
  },
};

const photo: Template = {
  face: { font: 'grotesk', color: 'ink', line: 1.05, spacing: -0.02 },
  name: 'Photo', title: 50,
  // Of a tall picture, the upper part is usually what matters.
  photo: { fit: 'fill', framing: { x: 0.5, y: 0.25, zoom: 1 } },
   backgrounds: ['plain', 'dots', 'grid'],
  palettes: [
    palette('Blue', '#FFFFFF', '#101828', '#475467', '#1F4FD8', '#FFFFFF', '#C9D6F5'),
    palette('Green', '#FFFFFF', '#12261C', '#43564B', '#1B6B45', '#FFFFFF', '#CFE8DA'),
    palette('Red', '#FFFFFF', '#2A1015', '#5F4A4E', '#BE123C', '#FFFFFF', '#F8D3DA'),
    palette('Dark', '#101828', '#FFFFFF', '#D0D5DD', '#FFD60A', '#111111', '#344054'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 64;
    const heading = title(c.title, faceOf(photo, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const high = s.height * (s.story ? 0.5 : s.square ? 0.34 : 0.444);
    const top = column(10 * k, [heading, s.details && text(c.details, inter(17 * k, 500, p.soft), w, 3)]);
    const scan = scanBlock(s, 96, p.soft, darkOf(p), 4, 'center');
    const left = w - (scan ? scan.width + 18 : 0);
    const half = (left - 18) / 2;
    const fact = (name: string, strong: string, rest: string) =>
      (strong || rest) &&
      column(4 * k, [
        text(name, small(12 * k, p.accent, 0.14), half, 1),
        text(strong, inter(19 * k, 800, p.ink), half, 3),
        text(rest, inter(15 * k, 500, p.soft), half, 3),
      ]);
    const [when, where] = [fact(c.when, c.shortDate, c.time), fact(c.where, c.venue, c.address)];
    const facts: Block = {
      width: left,
      height: Math.max(when ? when.height : 0, where ? where.height : 0),
      draw(pen, x, y) {
        if (when) when.draw(pen, x, y);
        if (where) where.draw(pen, x + (when ? half + 18 : 0), y);
      },
    };
    const bottom = ends(column(12 * k, [facts, made(s, p.soft)]), scan, w, 'bottom');
    const layout = stacked(s, top, bottom, 32, high + 18 + 20 * k, s.height - 28 - edge(s), (pen) => {
      surface(pen, s);
      if (s.image && !s.framing) {
        // Clear of the edges and of the tab, so that nothing covers it.
        const above = edge(s) + 16;
        return picture(pen, s.image, 16, above, WIDTH - 32, high + 18 - (tab?.height ?? 18) - 12 - above, null);
      }
      pen.ctx.fillStyle = p.panel;
      pen.ctx.fillRect(0, 0, WIDTH, high);
      if (s.image) return picture(pen, s.image, 0, 0, WIDTH, high, s.framing);
      const side = Math.min(170, high * 0.6);
      icon(pen.ctx, TYPE_LOOKS[s.type].icon, (WIDTH - side) / 2, (high - side) / 2 + edge(s) / 3, side, p.ink);
    });
    const tab = box(text(c.badge || c.label, small(14 * k, p.onAccent, 0.12), w - 32, 1), { fill: p.accent, padX: 16, padY: 10 * k, radius: 6 });
    if (tab) layout.blocks.push({ block: tab, x: 32, y: high + 18 - tab.height });
    return layout;
  },
};

const fresh: Template = {
  face: { font: 'serif', color: 'ink', line: 1 },
  name: 'Fresh', title: 74, backgrounds: ['plain', 'dots', 'stripes'],
  palettes: [
    palette('Green', '#E9F5DB', '#1B4332', '#2D4A3A', '#BC3D0A', '#FFFFFF', '#1B4332'),
    palette('Terracotta', '#FFF1E0', '#5A1E0B', '#6B3A28', '#2F6B3B', '#FFFFFF', '#9A3412'),
    palette('Berry', '#FCE9F0', '#5B1138', '#6E2F50', '#9D174D', '#FFFFFF', '#5B1138'),
    palette('Blue', '#E6F1FA', '#0F3557', '#2B4C6A', '#B45309', '#FFFFFF', '#0F3557'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 96;
    const heading = title(c.title, faceOf(fresh, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const badge = box(text(c.badge, small(13 * k, p.onAccent, 0.1), w * 0.55, 2), { fill: p.accent, padX: 12, padY: 7 * k, radius: 20 });
    const top = column(16 * k, [
      ends(text(c.label, small(13 * k, p.ink, 0.16), w - (badge ? badge.width + 12 : 0), 2), badge, w, 'middle'),
      heading,
      s.details && text(c.details, inter(18 * k, 500, p.soft), w, 3),
    ]);
    const scan = scanBlock(s, 100, p.ink, p.ink);
    const left = w - (scan ? scan.width + 20 : 0);
    const bottom = column(14 * k, [
      rule(w, 2, p.ink),
      column(4 * k, [
        text(c.longDate, { font: 'serif', size: 34 * k, color: p.ink, line: 1.1 }, w, 1),
        text(c.time, inter(20 * k, 800, p.ink), w, 1),
      ]),
      rule(w, 2, p.ink),
      ends(
        column(4 * k, [
          text(c.venue, inter(21 * k, 800, p.ink), left, 2), text(c.address, inter(16 * k, 500, p.soft), left, 3),
          space(4 * k), made(s, p.soft),
        ]),
        scan, w, 'bottom',
      ),
    ]);
    return stacked(s, top, bottom, 48, (s.square ? 38 : 48) + edge(s) * 0.7, s.height - 38 - edge(s) * 0.7, (pen) => {
      pen.ctx.fillStyle = p.panel;
      pen.ctx.fillRect(0, 0, WIDTH, s.height);
      surface(pen, s, 18, 18, WIDTH - 36, s.height - 36);
    });
  },
};

/** A wide stripe across the flyer, going up. */
export function band({ ctx }: Pen, middle: number, half: number, color: string) {
  const slope = Math.tan((8 * Math.PI) / 180) * (WIDTH / 2);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, middle - half + slope);
  ctx.lineTo(WIDTH, middle - half - slope);
  ctx.lineTo(WIDTH, middle + half - slope);
  ctx.lineTo(0, middle + half + slope);
  ctx.fill();
}

const sports: Template = {
  face: { font: 'barlow', color: 'ink', line: 0.92, upper: true },
  name: 'Sports', title: 88, backgrounds: ['band', 'stripes', 'plain'],
  palettes: [
    palette('Navy', '#0A2540', '#FFFFFF', '#D5E3F2', '#C6F432', '#0A2540', '#123A63'),
    palette('Black', '#151515', '#FFFFFF', '#DDDDDD', '#FF8A3D', '#151515', '#2B2B2B'),
    palette('Green', '#0B3D2A', '#FFFFFF', '#D3EBDD', '#FFD60A', '#0B3D2A', '#13553B'),
    palette('Red', '#6D1020', '#FFFFFF', '#F7D9DD', '#FFD60A', '#4A0913', '#871A2C'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 80;
    const heading = title(c.title, faceOf(sports, p, s.size), w - 8, s.breakWords);
    if (!heading) return null;
    const top = column(20 * k, [
      box(text(c.label, small(14 * k, p.onAccent, 0.14), w - 28, 1), { fill: p.accent, padX: 14, padY: 8 * k, skew: -10 }),
      heading,
      s.details && text(c.details, inter(18 * k, 500, p.soft), w, 3),
    ]);
    const scan = scanBlock(s, 108, p.soft, p.back);
    const left = w - (scan ? scan.width + 20 : 0);
    const bottom = ends(
      column(8 * k, [
        text(joined(c.shortDate, c.startTime), { font: 'barlow', size: 50 * k, color: p.accent, line: 1, upper: true }, left, 2),
        text(c.venue, inter(20 * k, 800, p.ink), left, 2),
        text(c.address, inter(16 * k, 500, p.soft), left, 2),
        box(text(c.badge, inter(15 * k, 800, p.ink), left - 24, 2), { border: p.ink, padX: 12, padY: 7 * k }),
        made(s, p.soft),
      ]),
      scan, w, 'bottom',
    );
    return stacked(s, top, bottom, 40, 40 + edge(s), s.height - 40 - edge(s), (pen) => {
      surface(pen, s);
      if (s.background === 'band') band(pen, s.height * 0.555, 75, p.panel);
    });
  },
};

const DARK = '#101828';
const GRAY = '#475467';

const school: Template = {
  face: { font: 'baloo', color: 'ink', line: 0.95 },
  name: 'School', title: 82, backgrounds: ['plain', 'confetti', 'grid'],
  palettes: [
    palette('Blue', '#1D4ED8', '#FFFFFF', '#E0EAFF', '#FFD23F', DARK, '#1D4ED8'),
    palette('Purple', '#6D28D9', '#FFFFFF', '#EDE4FF', '#7BE0AD', DARK, '#6D28D9'),
    palette('Teal', '#0F6B66', '#FFFFFF', '#D6F2EF', '#FFB347', DARK, '#0F6B66'),
    palette('Red', '#B4232F', '#FFFFFF', '#FFE3E3', '#FFD23F', DARK, '#B4232F'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 72;
    const heading = title(c.title, faceOf(school, p, s.size), w, s.breakWords);
    if (!heading) return null;
    // The title starts under the circle: white letters on it could not be read.
    const radius = s.square ? 82 : 120;
    const free = radius * 2 - 80 - 36 + 2;
    const label = text(c.label, small(14 * k, p.ink, 0.14), w - radius * 2 + 30, 2);
    const top = column(0, [
      label,
      space(Math.max(10, free - (label?.height ?? 0))),
      heading,
      s.details && c.details && space(12 * k),
      s.details && text(c.details, inter(18 * k, 500, p.soft), w, 3),
    ]);
    const scan = scanBlock(s, 96, GRAY, DARK, 0, 'center');
    const left = w - 44 - (scan ? scan.width + 16 : 0);
    const card = box(
      ends(
        column(5 * k, [
          text(joined(c.shortDate, c.time), { font: 'baloo', size: 30 * k, color: DARK, line: 1.05 }, left, 2),
          text(c.venue, inter(18 * k, 800, DARK), left, 2),
          text(c.address, inter(15 * k, 500, GRAY), left, 2),
          box(text(c.badge, small(13 * k, '#FFFFFF', 0.08), left - 24, 2), { fill: p.panel, padX: 12, padY: 6 * k, radius: 20 }),
          made(s, GRAY),
        ]),
        scan, w - 44, 'middle',
      ),
      { fill: '#FFFFFF', radius: 20, padX: 22, padY: 18 * k },
    );
    return stacked(s, top, card, 36, 36 + edge(s), s.height - 36 - edge(s), (pen) => {
      surface(pen, s);
      disc(pen, WIDTH + 70 - radius, radius - 80 + edge(s), radius, p.accent);
    });
  },
};

const faith: Template = {
  face: { font: 'cormorant', color: 'ink', line: 1, align: 'center' },
  name: 'Faith', title: 60, backgrounds: ['plain', 'rays', 'dots'],
  palettes: [
    palette('Purple', '#2E2150', '#FFFFFF', '#E4DCF5', '#E9C46A', '#2E2150', '#2E2150'),
    palette('Blue', '#12304F', '#FFFFFF', '#D6E4F2', '#F2D492', '#12304F', '#12304F'),
    palette('Wine', '#4A1226', '#FFFFFF', '#F3DCE3', '#F0C987', '#4A1226', '#4A1226'),
    palette('Ivory', '#FBF6EA', '#3A2A12', '#5C4A2E', '#85560F', '#FFFFFF', '#FBF6EA'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = 400;
    const heading = title(c.title, faceOf(faith, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const y = 20 + edge(s) * 0.5;
    const from = (s.square ? 54 : 86) + edge(s) * 0.8;
    const radius = s.square ? 150 : 249;
    const above = centered(c.badge || c.label, small(13 * k, p.accent, 0.2), s.square ? 300 : 270, 2);
    // The first line of the title must not touch the arch.
    const down = Math.min(radius, from + (above ? above.height + 16 * k : 0) - y);
    const free = WIDTH - 42 - 2 * (radius - Math.sqrt(radius ** 2 - (radius - down) ** 2));
    if (heading.first! > free - 16) return null;
    const top = column(16 * k, [
      above,
      { ...heading, width: w },
      rule(60, 2, p.accent),
      s.details && centered(c.details, inter(17 * k, 500, p.soft), w, 3),
    ], w);
    const bottom = column(6 * k, [
      centered(joined(c.longDate, c.startTime), { font: 'cormorant', size: 34 * k, color: p.accent, line: 1.05 }, w, 2),
      centered(c.venue, inter(18 * k, 800, p.ink), w, 2),
      centered(c.address, inter(15 * k, 500, p.soft), w, 2),
      space(2),
      scanBlock(s, 84, p.soft, darkOf(p), 0, 'center'),
      made(s, p.soft),
    ], w);
    return stacked(s, top, bottom, (WIDTH - w) / 2, from, s.height - (s.square ? 32 : 44) - edge(s) * 0.6, (pen) => {
      pen.ctx.fillStyle = p.back;
      pen.ctx.fillRect(0, 0, WIDTH, s.height);
      const arch = () => rounded(pen.ctx, 21, y, WIDTH - 42, s.height - 2 * y, radius, 6);
      pen.ctx.save();
      arch();
      pen.ctx.clip();
      pattern(pen.ctx, s.background, patternColor(p), 0, 0, WIDTH, s.height);
      pen.ctx.restore();
      arch();
      pen.ctx.strokeStyle = p.accent;
      pen.ctx.lineWidth = 2;
      pen.ctx.stroke();
    });
  },
};

const opening: Template = {
  face: { font: 'archivo', color: 'onAccent', line: 0.95, upper: true },
  name: 'Opening', title: 84, photo: { fit: 'fit', framing: { x: 0.5, y: 0.5, zoom: 1 } }, backgrounds: ['plain', 'dots', 'stripes'],
  palettes: [
    palette('Red', '#FFFFFF', '#111111', GRAY, '#D3183F', '#FFFFFF', '#F2F4F7'),
    palette('Blue', '#FFFFFF', '#111111', GRAY, '#1D4ED8', '#FFFFFF', '#F2F4F7'),
    palette('Green', '#FFFFFF', '#111111', GRAY, '#1B6B45', '#FFFFFF', '#F2F4F7'),
    palette('Black', '#FFFFFF', '#111111', GRAY, '#111111', '#FFD60A', '#F2F4F7'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 72;
    const heading = title(c.title, faceOf(opening, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const head = column(12 * k, [text(joined(c.label, c.city), small(14 * k, p.onAccent, 0.16), w, 2), heading])!;
    const from = 34 + edge(s);
    const split = from + head.height + 26 * k;
    const side = 92 * k;
    const tile: Block = {
      width: side,
      height: side,
      draw(pen, x, y) {
        const { ctx } = pen;
        // Without the round corners, which would cut it.
        if (s.image && !s.framing) return picture(pen, s.image, x, y, side, side, null);
        ctx.save();
        rounded(ctx, x, y, side, side, 12);
        ctx.fillStyle = p.panel;
        ctx.fill();
        ctx.clip();
        if (s.image) picture(pen, s.image, x, y, side, side, s.framing);
        else icon(ctx, TYPE_LOOKS[s.type].icon, x + side * 0.22, y + side * 0.22, side * 0.56, p.accent);
        ctx.restore();
      },
    };
    const place = column(5 * k, [
      text(c.venue, { font: 'archivo', size: 30 * k, color: p.ink, line: 1.08 }, w - side - 18, 2),
      s.details && text(c.details, inter(16 * k, 500, p.soft), w - side - 18, 3),
    ]);
    const stamp = box(
      text(c.badge, { font: 'archivo', size: 24 * k, color: p.ink, line: 1.15, upper: true }, w - 50, 2),
      { border: p.ink, line: 3, padX: 16, padY: 9 * k, rotate: -2 },
    );
    const scan = scanBlock(s, 96, p.soft, p.ink);
    const left = w - (scan ? scan.width + 20 : 0);
    const facts = ends(
      column(4 * k, [
        text(c.shortDate, inter(22 * k, 800, p.ink), left, 2), text(c.time, inter(18 * k, 800, p.ink), left, 1),
        text(c.address, inter(16 * k, 500, p.soft), left, 2), space(3 * k), made(s, p.soft),
      ]),
      scan, w, 'bottom',
    );
    const intro = beside(18, tile, place)!;
    const to = s.height - 30 - edge(s);
    const start = split + 24 * k;
    const gap = (to - start - intro.height - facts.height - (stamp?.height ?? 0)) / (stamp ? 2 : 1);
    return {
      room: gap - 12 * k,
      under(pen) {
        surface(pen, s);
        pen.ctx.fillStyle = p.accent;
        pen.ctx.fillRect(0, 0, WIDTH, split);
      },
      blocks: [
        { block: head, x: 36, y: from },
        { block: intro, x: 36, y: start },
        ...(stamp ? [{ block: stamp, x: 36, y: start + intro.height + gap }] : []),
        { block: facts, x: 36, y: to - facts.height },
      ],
    };
  },
};

/** A string of paper flags along the top. */
export function flags({ ctx }: Pen, p: Palette, height: number) {
  const colors = [p.accent, p.panel, '#FFFFFF', '#FF922B'];
  const each = (WIDTH - 20 - 8 * 6) / 9;
  for (let i = 0; i < 9; i++) {
    const x = 10 + i * (each + 6);
    ctx.fillStyle = colors[i % 4];
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + each, 0);
    ctx.lineTo(x + each / 2, height);
    ctx.fill();
  }
}

const fiesta: Template = {
  face: { font: 'lilita', color: 'accent', line: 0.92, upper: true },
  name: 'Fiesta', title: 108, backgrounds: ['plain', 'confetti', 'rays'],
  palettes: [
    palette('Pink', '#A61E4D', '#FFFFFF', '#FBD5E3', '#FFD43B', '#A61E4D', '#22B8CF'),
    palette('Teal', '#0B6670', '#FFFFFF', '#D5F1F4', '#FFD43B', '#0B6670', '#FF6B9A'),
    palette('Purple', '#5B2A9D', '#FFFFFF', '#EADDFB', '#FFC94D', '#5B2A9D', '#2EC4B6'),
    palette('Green', '#17603A', '#FFFFFF', '#D6F0E0', '#FFD43B', '#17603A', '#FF7A59'),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 80;
    const heading = title(c.title, faceOf(fiesta, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const top = column(14 * k, [
      text(joined(c.label, c.city), small(14 * k, p.ink, 0.16), w, 2),
      heading,
      s.details && text(c.details, inter(19 * k, 700, p.ink), w, 3),
    ]);
    const scan = scanBlock(s, 104, p.ink, p.back, 8);
    const left = w - (scan ? scan.width + 20 : 0);
    const bottom = ends(
      column(6 * k, [
        text(c.longDate, { font: 'lilita', size: 36 * k, color: p.ink, line: 1.05 }, left, 2),
        text(c.time, inter(22 * k, 800, p.ink), left, 1),
        text(c.venue, inter(19 * k, 800, p.ink), left, 2),
        text(c.address, inter(15 * k, 500, p.soft), left, 2),
        box(text(c.badge, small(14 * k, p.back, 0.08), left - 24, 2), { fill: '#FFFFFF', padX: 12, padY: 7 * k, radius: 20 }),
        space(1), made(s, p.ink),
      ]),
      scan, w, 'bottom',
    );
    return stacked(s, top, bottom, 40, (s.square ? 62 : 72) + edge(s) * 0.8, s.height - 34 - edge(s), (pen) => {
      surface(pen, s);
      flags(pen, p, 46);
    });
  },
};

const classic: Template = {
  face: { font: 'inter', weight: 800, color: 'ink', line: 1.04, spacing: -0.03 },
  name: 'Classic', title: 52, backgrounds: ['plain', 'grid', 'dots'],
  palettes: [
    palette('Blue', '#FFFFFF', DARK, GRAY, '#2563EB', '#FFFFFF', '#FFFFFF'),
    palette('Green', '#FFFFFF', DARK, GRAY, '#15713F', '#FFFFFF', '#FFFFFF'),
    palette('Orange', '#FFFDF8', '#1C1917', '#57534E', '#B93A0B', '#FFFFFF', '#FFFDF8'),
    palette('Dark', DARK, '#FFFFFF', '#D0D5DD', '#FFD60A', DARK, DARK),
  ],
  build(s) {
    const { c, p, k } = s;
    const w = WIDTH - 88;
    const heading = title(c.title, faceOf(classic, p, s.size), w, s.breakWords);
    if (!heading) return null;
    const date = c.day
      ? column(8 * k, [
          rule(124 * k, 6, p.accent),
          text(joined(c.weekday, c.month), small(14 * k, p.accent, 0.16), w / 2, 1),
          text(c.day, inter(112 * k, 900, p.ink, { line: 0.9, spacing: -0.04 }), w / 2, 1),
        ])
      : null;
    const top = column(24 * k, [
      labels(date, (rest) => text(c.label, small(13 * k, p.soft, 0.16, { align: 'right' }), rest, 2), w, 'top'),
      heading,
      s.details && text(c.details, inter(18 * k, 500, p.soft), w, 3),
    ]);
    const scan = scanBlock(s, 96, p.soft, darkOf(p));
    const left = w - (scan ? scan.width + 20 : 0);
    const severalDays = c.shortDate.includes('–');
    const bottom = column(16 * k, [
      rule(w, 2, p.ink),
      ends(
        column(4 * k, [
          severalDays && text(c.shortDate, inter(20 * k, 800, p.ink), left, 2),
          text(c.time, inter(22 * k, 800, p.ink), left, 1), text(c.venue, inter(18 * k, 800, p.ink), left, 2),
          text(c.address, inter(16 * k, 500, p.soft), left, 2), space(2 * k),
          text(c.badge, inter(15 * k, 800, p.accent), left, 2), space(2 * k), made(s, p.soft),
        ]),
        scan, w, 'bottom',
      ),
    ]);
    return stacked(s, top, bottom, 44, 44 + edge(s), s.height - 40 - edge(s), (pen) => surface(pen, s));
  },
};

export const TEMPLATES = { bold, night, photo, fresh, sports, school, faith, opening, fiesta, classic };
export type TemplateId = keyof typeof TEMPLATES;

/** The one shown first for each type of event. */
export const FIRST: Record<EventType, TemplateId> = {
  'yard-sale': 'bold', 'farmers-market': 'fresh', community: 'photo', school: 'school', church: 'faith', music: 'night',
  food: 'fresh', sports: 'sports', arts: 'classic', business: 'opening', festival: 'fiesta', other: 'classic',
};

/** The colors that an event gets on its own: always the same ones for the same event. */
export const paletteFor = (id: string, template: TemplateId): number => (mark(id) >>> 20) % TEMPLATES[template].palettes.length;

export interface Choice {
  template: TemplateId;
  palette: number;
  background: Background;
  format: Format;
}

export interface Result {
  drawn: Drawn[];
  /** Where the blocks went, for the checks. */
  blocks: { x: number; y: number; width: number; height: number }[];
  titleSize: number;
  fits: boolean;
  /** The place of the picture, if there is one, in a page WIDTH wide. */
  photo?: Pen['photo'];
}

interface Extras {
  cells: boolean[][] | null;
  image: ImageBitmap | null;
  /** What the person chose to see of the picture. */
  framing?: Framing | null;
  /** Without it, what the template does. */
  fit?: Fit;
  type: EventType;
}

/** Where everything goes in a flyer. */
export function compose(choice: Choice, c: Content, extras: Extras) {
  const template: Template = TEMPLATES[choice.template];
  const { width, height } = FORMATS[choice.format];
  const story = choice.format === 'story';
  const sheet = {
    ...extras, c, p: template.palettes[choice.palette], height: (WIDTH * height) / width, story,
    square: choice.format === 'square', image: template.photo ? extras.image : null, background: choice.background,
    framing: (extras.fit ?? template.photo?.fit) === 'fit' ? null : extras.framing ?? template.photo?.framing ?? null,
  };

  const biggest = template.title * (story ? 1.2 : 1);
  const smallest = 20;
  /** The largest title that fits with everything else at the scale k. */
  const attempt = (k: number, details: boolean, breakWords: boolean) => {
    for (let size = biggest * Math.max(1, k); size >= smallest; size -= 1) {
      const layout = template.build({ ...sheet, size, k, details, breakWords });
      if (layout && layout.room >= 0) return { layout, size };
    }
    return null;
  };
  // From the original size down. The details are left out before the rest gets small.
  const [large, little] = story ? [[1.2, 1.1, 1, 0.9], [0.8, 0.72]] : [[1, 0.93, 0.86], [0.8, 0.74, 0.68]];
  const order = [large, little].flatMap((scales) =>
    (c.details ? [true, false] : [false]).flatMap((details) => scales.map((k) => ({ k, details }))),
  );
  type Found = ReturnType<typeof attempt>;
  let best: Found = null;
  for (const breakWords of [false, true]) {
    const tried: Found[] = [];
    const result = (i: number) => (i in tried ? tried[i] : (tried[i] = attempt(order[i].k, order[i].details, breakWords)));
    // A large title, if it can be; otherwise, the best balance with the rest.
    for (const share of [0.6, 0.48, 0.38, 0]) {
      best = order.reduce<Found>((found, _, i) => {
        const one = found ?? result(i);
        return one && one.size >= biggest * share ? one : null;
      }, null);
      if (best) break;
    }
    if (best) break;
  }
  // With little to say, everything grows.
  if (best && best.size >= biggest && best.layout.room > sheet.height * 0.16) {
    for (const more of [1.35, 1.25, 1.15]) {
      const larger = attempt((story ? 1.2 : 1) * more, c.details !== '', false);
      if (larger && larger.size >= best.size) {
        best = larger;
        break;
      }
    }
  }
  const fits = best !== null;
  best ??= {
    layout: template.build({ ...sheet, size: smallest, k: 0.68, details: false, breakWords: true })!,
    size: smallest,
  };

  return { ...best, fits, height: sheet.height };
}

export function drawOn(pen: Pen, layout: Layout) {
  layout.under(pen);
  for (const { block, x, y } of layout.blocks) block.draw(pen, x, y);
}

/** Draws a flyer. The canvas gets the given width in pixels, or that of the file. */
export function render(canvas: HTMLCanvasElement, choice: Choice, c: Content, extras: Extras, pixels?: number): Result {
  const { width, height } = FORMATS[choice.format];
  const scale = (pixels ?? width) / WIDTH;
  canvas.width = Math.round(WIDTH * scale);
  canvas.height = Math.round((canvas.width * height) / width);
  const best = compose(choice, c, extras);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const pen: Pen = { ctx, scale, drawn: [] };
  drawOn(pen, best.layout);
  return {
    photo: pen.photo, drawn: pen.drawn, titleSize: best.size, fits: best.fits,
    blocks: best.layout.blocks.map(({ block, x, y }) => ({ x, y, width: block.width, height: block.height })),
  };
}
