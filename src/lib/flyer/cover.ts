// The flyer that an event without a picture gets on its own: a small one on the cards, with its
// title and its date, and a whole one on its page. They are SVG inside the HTML, drawn from the
// event with the templates of the flyer maker: there is no file, and nothing is saved.
import { encode } from 'uqr';
import type { EventType } from '../event-types.ts';
import { mark, type SiteEvent } from '../events.ts';
import type { Background } from './backgrounds.ts';
import { contentOf, factsOf, flyerUrl, type Language } from './content.ts';
import { box, centered, icon, measureWithoutFonts, rounded, rule, text, title, WIDTH, type Block, type Pen, type TextStyle } from './layout.ts';
import { SvgContext } from './svg.ts';
import { band, compose, disc, drawOn, faceOf, FIRST, flags, paletteFor, surface, TEMPLATES, type Palette, type Template, type TemplateId } from './templates.ts';
import { TYPE_LOOKS } from '../brand.ts';

measureWithoutFonts();

/** The place of the picture on a card is 16:9. */
const HEIGHT = 304;

export interface CoverFacts {
  id: string;
  type: EventType;
  title: string;
  /** The date as the card says it. */
  short: string;
}

/** Dots and confetti are hundreds of shapes, too much for every card. */
const LIGHT: Background[] = ['plain', 'band', 'rays', 'stripes', 'grid'];

/** The colors and the background come from the id, so that an event looks the same everywhere. */
export function lookFor(id: string, type: EventType) {
  const template = FIRST[type];
  const backgrounds = (TEMPLATES[template] as Template).backgrounds.filter((b) => LIGHT.includes(b));
  return { template, palette: paletteFor(id, template), background: backgrounds[(mark(id) >>> 11) % backgrounds.length] };
}

const svg = (height: number, draw: (pen: Pen) => void): string => {
  const ctx = new SvgContext();
  draw({ ctx: ctx as unknown as CanvasRenderingContext2D, scale: 1, drawn: [] });
  return `<svg viewBox="0 0 ${WIDTH} ${height}" preserveAspectRatio="xMidYMid slice">${ctx.markup}</svg>`;
};

interface Cover {
  /** The place of the title: from the left, its width, and its first and last lines. */
  x: number;
  w: number;
  top: number;
  bottom: number;
  /** Goes at the bottom of that place. */
  date: Block | null;
  middle?: boolean;
  /** Between the title and the date. */
  gap?: number;
  under(pen: Pen): void;
}

type Design = (p: Palette, short: string, under: (pen: Pen) => void, type: EventType) => Cover;

const same = (template: TemplateId, p: Palette, size: number, color: string): TextStyle => ({ ...faceOf(TEMPLATES[template], p, size), color, line: 1.1 });
const inter = (size: number, color: string): TextStyle => ({ font: 'inter', weight: 800, size, color, line: 1.2 });

/** Each one has the letters, the colors and the main drawing of its template. */
const DESIGNS: Record<TemplateId, Design> = {
  bold: (p, short, under) => ({
    x: 34, w: 472, top: 28, bottom: 274, under,
    date: box(text(short, same('bold', p, 30, p.onAccent), 430, 1), { fill: p.accent, padX: 16, padY: 6, rotate: -2 }),
  }),
  night: (p, short, under) => ({
    x: 34, w: 472, top: 30, bottom: 278,
    date: text(short, same('night', p, 46, p.accent), 360, 1),
    under(pen) {
      under(pen);
      disc(pen, 488, 284, 76, p.accent);
    },
  }),
  photo: (p, short, under, type) => ({
    x: 182, w: 328, top: 30, bottom: 274, middle: true,
    date: text(short, inter(26, p.accent), 328, 2),
    under(pen) {
      under(pen);
      pen.ctx.fillStyle = p.panel;
      pen.ctx.fillRect(0, 0, 154, HEIGHT);
      icon(pen.ctx, TYPE_LOOKS[type].icon, 29, 104, 96, p.ink);
    },
  }),
  fresh: (p, short, under) => ({
    x: 44, w: 452, top: 34, bottom: 272,
    date: text(short, same('fresh', p, 34, p.accent), 452, 1),
    under(pen) {
      under(pen);
      pen.ctx.strokeStyle = p.panel;
      pen.ctx.lineWidth = 14;
      rounded(pen.ctx, 7, 7, WIDTH - 14, HEIGHT - 14, 0);
      pen.ctx.stroke();
    },
  }),
  sports: (p, short, under) => ({
    x: 34, w: 468, top: 30, bottom: 278, under,
    date: text(short, same('sports', p, 42, p.accent), 468, 1),
  }),
  school: (p, short, under) => ({
    x: 34, w: 472, top: 28, bottom: 276,
    date: box(text(short, same('school', p, 28, '#101828'), 380, 1), { fill: '#FFFFFF', padX: 18, padY: 4, radius: 22 }),
    under(pen) {
      under(pen);
      disc(pen, 500, 290, 76, p.accent);
    },
  }),
  faith: (p, short, under) => ({
    x: 64, w: 412, top: 46, bottom: 266, middle: true,
    date: centered(short, same('faith', p, 34, p.accent), 412, 1),
    under(pen) {
      under(pen);
      pen.ctx.strokeStyle = p.accent;
      pen.ctx.lineWidth = 2;
      rounded(pen.ctx, 16, 16, WIDTH - 32, HEIGHT - 32, 110, 6);
      pen.ctx.stroke();
    },
  }),
  opening: (p, short, under) => ({
    x: 34, w: 472, top: 26, bottom: 290, gap: 34,
    date: text(short, inter(30, p.ink), 472, 1),
    under(pen) {
      under(pen);
      pen.ctx.fillStyle = p.accent;
      pen.ctx.fillRect(0, 0, WIDTH, 230);
    },
  }),
  fiesta: (p, short, under) => ({
    x: 34, w: 472, top: 52, bottom: 278,
    date: text(short, same('fiesta', p, 36, p.ink), 472, 1),
    under(pen) {
      under(pen);
      flags(pen, p, 36);
    },
  }),
  classic: (p, short, under) => ({
    x: 36, w: 468, top: 58, bottom: 274,
    date: text(short, inter(28, p.accent), 468, 1),
    under(pen) {
      under(pen);
      rule(124, 7, p.accent).draw(pen, 36, 32);
    },
  }),
};

/** The size goes down until the whole title fits. Its words are broken only when nothing else works. */
function largest(content: string, style: (size: number) => TextStyle, from: number, width: number, height: number): Block {
  for (const breakWords of [false, true]) {
    for (let size = from; size >= 14; size -= 1) {
      const block = title(content, style(size), width, breakWords);
      if (block && block.height <= height) return block;
    }
  }
  return title(content, style(14), width, true)!;
}

/** For a card. */
export function coverSvg(e: CoverFacts): string {
  const { template: id, palette, background } = lookFor(e.id, e.type);
  const template: Template = TEMPLATES[id];
  const p = template.palettes[palette];
  const cover = DESIGNS[id](p, e.short, (pen) => {
    surface(pen, { p, background, height: HEIGHT });
    if (background === 'band') band(pen, 150, 62, p.panel);
  }, e.type);
  const { x, w, top, bottom, date, gap = 16 } = cover;
  const end = bottom - (date?.height ?? 0);
  const heading = largest(e.title, (size) => faceOf(template, p, size), Math.min(template.title * 1.1, 120), w, end - top - gap);
  const down = cover.middle ? (end - top - gap - heading.height) / 2 : 0;
  return svg(HEIGHT, (pen) => {
    cover.under(pen);
    heading.draw(pen, x, top + down);
    date?.draw(pen, x, cover.middle ? top + down + heading.height + gap : end);
  });
}

/** For the page of the event: what the flyer maker shows first for it. */
export function flyerSvg(e: SiteEvent, language: Language, now: number): string {
  const { template, palette } = lookFor(e.id, e.eventType);
  const { layout, height } = compose(
    { template, palette, background: (TEMPLATES[template] as Template).backgrounds[0], format: 'portrait' },
    contentOf(factsOf(e), language, '', now),
    { cells: encode(flyerUrl(e.id, language), { ecc: 'M', border: 0 }).data, image: null, type: e.eventType },
  );
  return svg(height, (pen) => drawOn(pen, layout));
}
