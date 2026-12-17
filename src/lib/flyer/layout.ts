// A small layout engine for the flyers, on a canvas. Everything is measured in
// units of a page 540 wide, so that a flyer is the same at any size: the preview
// and the file only differ in how many pixels a unit has.
import { placed, whole, type Framing, type Size } from './framing.ts';
import { EF, COLORS } from '../brand.ts';
import { measureFromTable, SvgContext } from './svg.ts';

export const WIDTH = 540;

/** The fonts of the templates. They have names of their own, so that nothing is drawn before they are ready. */
export const FONT_FILES = {
  inter: { file: 'inter', weight: '100 900' },
  anton: { file: 'anton', weight: '400' },
  bebas: { file: 'bebas-neue', weight: '400' },
  grotesk: { file: 'space-grotesk', weight: '700' },
  serif: { file: 'dm-serif-display', weight: '400' },
  barlow: { file: 'barlow-condensed', weight: '800', style: 'italic' },
  baloo: { file: 'baloo-2', weight: '800' },
  cormorant: { file: 'cormorant-garamond', weight: '700' },
  archivo: { file: 'archivo-black', weight: '400' },
  lilita: { file: 'lilita-one', weight: '400' },
} as const;
export type FontName = keyof typeof FONT_FILES;

export async function loadFonts(): Promise<void> {
  const fonts = await Promise.all(
    Object.entries(FONT_FILES).map(([name, font]) =>
      new FontFace(`flyer-${name}`, `url(/fonts/${font.file}.woff2)`, {
        weight: font.weight,
        style: 'style' in font ? font.style : 'normal',
      }).load(),
    ),
  );
  for (const font of fonts) document.fonts.add(font);
}

export interface TextStyle {
  font: FontName;
  size: number;
  color: string;
  weight?: number;
  /** Height of a line and space between letters, in ems. */
  line?: number;
  spacing?: number;
  upper?: boolean;
  align?: 'left' | 'center' | 'right';
}

/** A piece of text that was drawn, for the checks. */
export interface Drawn {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Block {
  width: number;
  /** Width of the first line of a text. */
  first?: number;
  height: number;
  draw(pen: Pen, x: number, y: number): void;
}

export interface Pen {
  /** A canvas, or an SvgContext in its place. */
  ctx: CanvasRenderingContext2D;
  /** Pixels in a unit. */
  scale: number;
  drawn: Drawn[];
  /** Where the picture went. */
  photo?: { x: number; y: number } & Size;
}

// Always measured at one size, so that lines break at the same place at any scale.
const MEASURE_AT = 100;
let ruler: CanvasRenderingContext2D | undefined;
/** The pages that draw as SVG do not have the fonts ready: they know the width of each letter. */
let fromTable = false;
export const measureWithoutFonts = (): void => void (fromTable = true);
/** Finding the size of a title asks for the same widths again and again. */
const measured = new Map<string, TextMetrics>();

const fontOf = (s: TextStyle, size: number) =>
  `${'style' in FONT_FILES[s.font] ? 'italic ' : ''}${s.weight ?? FONT_FILES[s.font].weight} ${size}px flyer-${s.font}, sans-serif`;

function measure(text: string, style: TextStyle): TextMetrics {
  const font = fontOf(style, MEASURE_AT);
  const key = `${font}|${text}`;
  let known = measured.get(key);
  if (!known) {
    if (fromTable) known = measureFromTable(text, font);
    else {
      ruler ??= document.createElement('canvas').getContext('2d')!;
      ruler.font = font;
      known = ruler.measureText(text);
    }
    if (measured.size > 20_000) measured.clear();
    measured.set(key, known);
  }
  return known;
}

const widthOf = (text: string, s: TextStyle): number =>
  (measure(text, s).width / MEASURE_AT + (s.spacing ?? 0) * Math.max(0, [...text].length - 1)) * s.size;

/** Lines break at spaces, but not at the fixed ones. A separator is not left at the end of a line. */
const closed = (line: string) => line.replace(/[ \u00a0]·$/, '');

/** Null when a word does not fit, unless it may be broken. */
function wrap(text: string, style: TextStyle, width: number, breakWords: boolean): string[] | null {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(/[^\S\u00a0]+/).filter(Boolean)) {
    while (widthOf(word, style) > width) {
      if (!breakWords) return null;
      let n = [...word].length - 1;
      while (n > 1 && widthOf([...word].slice(0, n).join(''), style) > width) n--;
      if (line) lines.push(closed(line));
      line = '';
      lines.push([...word].slice(0, n).join(''));
      word = [...word].slice(n).join('');
    }
    const longer = line ? `${line} ${word}` : word;
    if (line && widthOf(longer, style) > width) {
      lines.push(closed(line));
      line = word;
    } else line = longer;
  }
  return line ? [...lines, line] : lines;
}

/** The outline of a drawing, for the context that gets it. */
const outline = (ctx: Pen['ctx'], path: string): Path2D =>
  (ctx as unknown) instanceof SvgContext ? (path as unknown as Path2D) : new Path2D(path);

/** Capitals with an accent need more room between lines. */
const ACCENTS = /[À-ÖØ-Þ]/;

function lines(rows: string[], style: TextStyle, width: number): Block {
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = measure('x', style);
  const tight = (style.line ?? 1.2) < 1.1 && rows.length > 1 && rows.slice(1).some((r) => ACCENTS.test(r));
  const step = style.size * ((style.line ?? 1.2) + (tight ? 0.14 : 0));
  const baseline = step / 2 + ((up - down) / 2 / MEASURE_AT) * style.size;
  return {
    width: Math.max(0, ...rows.map((r) => widthOf(r, style))),
    first: rows.length > 0 ? widthOf(rows[0], style) : 0,
    height: rows.length * step,
    draw({ ctx, drawn }, x, y) {
      ctx.font = fontOf(style, style.size);
      ctx.fillStyle = style.color;
      ctx.textBaseline = 'alphabetic';
      rows.forEach((row, i) => {
        const long = widthOf(row, style);
        const left = x + (style.align === 'center' ? (width - long) / 2 : style.align === 'right' ? width - long : 0);
        const base = y + i * step + baseline;
        if ((ctx as unknown) instanceof SvgContext) {
          (ctx as unknown as SvgContext).line(row, left, base, long, (style.spacing ?? 0) * style.size);
        } else if (style.spacing) {
          // Letter by letter: not every browser has ctx.letterSpacing.
          // The place of each one counts its distance to the one before (kerning).
          const letters = [...row];
          letters.forEach((letter, n) =>
            ctx.fillText(letter, left + widthOf(letters.slice(0, n + 1).join(''), style) - widthOf(letter, style), base),
          );
        } else ctx.fillText(row, left, base);
        const ink = measure(row, style);
        drawn.push({
          text: row, x: left, width: long,
          y: base - (ink.actualBoundingBoxAscent / MEASURE_AT) * style.size,
          height: ((ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent) / MEASURE_AT) * style.size,
        });
      });
    },
  };
}

const shown = (text: string, style: TextStyle) => (style.upper ? text.toLocaleUpperCase() : text).trim();

/** Text that gets smaller before it takes more than the given lines. It is never cut. */
export function text(content: string, style: TextStyle, width: number, maxLines = 2): Block | null {
  const value = shown(content, style);
  if (!value) return null;
  const least = Math.min(style.size, Math.max(11, style.size * 0.6));
  for (let size = style.size; size > least; size -= 0.5) {
    const rows = wrap(value, { ...style, size }, width, false);
    if (rows && rows.length <= maxLines) return lines(rows, { ...style, size }, width);
  }
  return lines(wrap(value, { ...style, size: least }, width, true)!, { ...style, size: least }, width);
}

/** The title at exactly this size, or null when a word is too wide. */
export function title(content: string, style: TextStyle, width: number, breakWords: boolean): Block | null {
  const rows = wrap(shown(content, style), style, width, breakWords);
  return rows && lines(rows, style, width);
}

type Maybe = Block | null | false | '';
const present = (blocks: Maybe[]) => blocks.filter((b): b is Block => Boolean(b));

/** One under another. With a width, they are centered in it. */
export function column(gap: number, blocks: Maybe[], center?: number): Block | null {
  const items = present(blocks);
  if (items.length === 0) return null;
  return {
    width: center ?? Math.max(...items.map((b) => b.width)),
    height: items.reduce((sum, b) => sum + b.height, gap * (items.length - 1)),
    draw(pen, x, y) {
      for (const b of items) {
        // Centered text already knows the width.
        b.draw(pen, center === undefined || b.width > center ? x : x + (center - b.width) / 2, y);
        y += b.height + gap;
      }
    },
  };
}

/** Centered lines, as wide as the text in them. */
export const centered = (content: string, style: TextStyle, width: number, maxLines = 2): Block | null => {
  const block = text(content, { ...style, align: 'center' }, width, maxLines);
  return block && { ...block, width };
};

/** Two blocks at the ends of a line. */
export function ends(left: Maybe, right: Maybe, width: number, at: 'top' | 'middle' | 'bottom'): Block {
  const items = present([left, right]);
  const height = Math.max(0, ...items.map((b) => b.height));
  const top = (b: Block) => (at === 'top' ? 0 : at === 'middle' ? (height - b.height) / 2 : height - b.height);
  return {
    width,
    height,
    draw(pen, x, y) {
      if (left) left.draw(pen, x, y + top(left));
      if (right) right.draw(pen, x + width - right.width, y + top(right));
    },
  };
}

export const beside = (gap: number, left: Maybe, right: Maybe): Block | null => {
  if (!left || !right) return left || right || null;
  return ends(left, right, left.width + gap + right.width, 'middle');
};

export interface BoxStyle {
  fill?: string;
  border?: string;
  line?: number;
  radius?: number;
  padX: number;
  padY: number;
  rotate?: number;
  skew?: number;
}

/** A label, stamp or card around a block. */
export function box(content: Block | null, style: BoxStyle, width?: number): Block | null {
  if (!content) return null;
  const [w, h] = [width ?? content.width + style.padX * 2, content.height + style.padY * 2];
  return {
    width: w,
    height: h,
    draw(pen, x, y) {
      const { ctx } = pen;
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      if (style.rotate) ctx.rotate((style.rotate * Math.PI) / 180);
      if (style.skew) ctx.transform(1, 0, Math.tan((style.skew * Math.PI) / 180), 1, 0, 0);
      ctx.translate(-w / 2, -h / 2);
      rounded(ctx, 0, 0, w, h, style.radius ?? 0);
      if (style.fill) {
        ctx.fillStyle = style.fill;
        ctx.fill();
      }
      if (style.border) {
        const line = style.line ?? 2;
        rounded(ctx, line / 2, line / 2, w - line, h - line, Math.max(0, (style.radius ?? 0) - line / 2));
        ctx.strokeStyle = style.border;
        ctx.lineWidth = line;
        ctx.stroke();
      }
      const before = pen.drawn.length;
      content.draw(pen, style.padX, style.padY);
      for (const d of pen.drawn.slice(before)) {
        d.x += x;
        d.y += y;
      }
      ctx.restore();
    },
  };
}

/** Corners of one radius, or of one for the top and another for the bottom. */
export function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: number, bottom = top) {
  const [t, b] = [Math.min(top, w / 2, h / 2), Math.min(bottom, w / 2, h / 2)];
  ctx.beginPath();
  ctx.moveTo(x + t, y);
  ctx.arcTo(x + w, y, x + w, y + h, t);
  ctx.arcTo(x + w, y + h, x, y + h, b);
  ctx.arcTo(x, y + h, x, y, b);
  ctx.arcTo(x, y, x + w, y, t);
  ctx.closePath();
}

export const rule = (width: number, height: number, color: string): Block => ({
  width,
  height,
  draw({ ctx }, x, y) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  },
});

export const space = (height: number): Block => ({ width: 0, height, draw() {} });

/** A QR code on white. In the files its squares have whole pixels, so that cameras read it well. */
export function qrCode(cells: boolean[][] | null, size: number, color: string, radius = 0): Block | null {
  if (!cells) return null;
  return {
    width: size,
    height: size,
    draw({ ctx }, x, y) {
      ctx.fillStyle = '#ffffff';
      rounded(ctx, x, y, size, size, radius);
      ctx.fill();
      if ((ctx as unknown) instanceof SvgContext) {
        // The dark squares next to each other are one piece: without it, thin lines show between them.
        const cell = size / (cells.length + 6);
        const path = cells.map((row, r) => row.map((dark, c) => {
          if (!dark || row[c - 1]) return '';
          const end = row.indexOf(false, c);
          return `M${c} ${r}h${(end < 0 ? row.length : end) - c}v1H${c}z`;
        }).join('')).join('');
        ctx.save();
        ctx.translate(x + 3 * cell, y + 3 * cell);
        ctx.scale(cell, cell);
        ctx.fillStyle = color;
        ctx.fill(outline(ctx, path));
        ctx.restore();
        return;
      }
      const { a: scale, e, f } = ctx.getTransform();
      const exact = (size * scale) / (cells.length + 6);
      const cell = exact < 3 ? exact : Math.floor(exact);
      const side = cell * cells.length;
      const [left, top] = [e + x * scale, f + y * scale].map((v) => Math.round(v + (size * scale - side) / 2));
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = color;
      cells.forEach((row, r) => row.forEach((dark, c) => dark && ctx.fillRect(left + c * cell, top + r * cell, cell, cell)));
      ctx.restore();
    },
  };
}

/** The stamp of EventFinder, small, next to some words. */
export function signature(words: string, size: number, color: string): Block {
  const label = lines([words], { font: 'inter', size, weight: 700, color, line: 1.2, spacing: 0.02 }, WIDTH);
  const mark = size * 1.5;
  return {
    width: mark + size * 0.5 + label.width,
    height: mark,
    draw(pen, x, y) {
      const { ctx } = pen;
      const s = mark / 192;
      ctx.save();
      ctx.translate(x + mark / 2, y + mark / 2);
      ctx.rotate((-8 * Math.PI) / 180);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(0, 0, 88.5, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.yellow;
      ctx.fill();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.translate((-EF.width * 1.1) / 2, (EF.height * 1.1) / 2);
      ctx.scale(1.1, 1.1);
      ctx.fillStyle = COLORS.ink;
      ctx.fill(outline(ctx, EF.E + EF.F));
      ctx.restore();
      label.draw(pen, x + mark + size * 0.5, y + (mark - label.height) / 2);
    },
  };
}

/** A picture in its place: the part that the framing says, or the whole of it without one. */
export function picture(pen: Pen, image: ImageBitmap, x: number, y: number, width: number, height: number, framing: Framing | null) {
  const { ctx } = pen;
  pen.photo = { x, y, width, height };
  const seen = framing ? placed(image, pen.photo, framing) : whole(image, pen.photo);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, x + seen.left, y + seen.top, seen.width, seen.height);
  ctx.restore();
}

/** One of the drawings of the types of event, 24 x 24. */
export function icon(ctx: CanvasRenderingContext2D, path: string, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.75;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(outline(ctx, path));
  ctx.restore();
}
