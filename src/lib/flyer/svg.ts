// Draws a flyer as SVG inside the HTML, with the same code that draws it on a canvas: this stands
// in for the context of the canvas. It works without a browser, and before the fonts are there.
import { LETTERS, WIDTHS } from './widths.ts';

const place = new Map([...LETTERS].map((letter, i) => [letter, i]));
/** In thousandths of the size. A letter that was not measured counts as a wide one. */
const widthOf = (letters: string, letter: string): number => {
  const i = place.get(letter);
  return i === undefined ? 1100 : parseInt(letters.slice(i * 2, i * 2 + 2), 36);
};

/** "italic 800 100px flyer-barlow, sans-serif" */
function readFont(font: string) {
  const [, italic, weight, size, name] = font.match(/^(italic )?(\d+) ([\d.]+)px flyer-(\w+)/)!;
  return { italic: Boolean(italic), weight, size: Number(size), name };
}

/** What measureText says, from the widths of the letters. */
export function measureFromTable(text: string, font: string): TextMetrics {
  const { weight, size, name } = readFont(font);
  const face = WIDTHS[name + weight];
  const k = size / 1000;
  return {
    width: [...text].reduce((sum, letter) => sum + widthOf(face.letters, letter), 0) * k,
    fontBoundingBoxAscent: face.up * k,
    fontBoundingBoxDescent: face.down * k,
    actualBoundingBoxAscent: (/[À-ÖØ-Þ]/.test(text) ? face.accent : face.capital) * k,
    actualBoundingBoxDescent: face.tail * k,
  } as TextMetrics;
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const n = (value: number) => String(Math.round(value * 10) / 10);

type Matrix = [number, number, number, number, number, number];
const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f,
];

/** The part of CanvasRenderingContext2D that the flyers without a picture use. */
export class SvgContext {
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  font = '';
  textBaseline = 'alphabetic';
  /** The elements drawn so far. */
  markup = '';
  #at: Matrix = [1, 0, 0, 1, 0, 0];
  #saved: Matrix[] = [];
  #path = '';

  save() { this.#saved.push(this.#at); }
  restore() { this.#at = this.#saved.pop() ?? this.#at; }
  transform(...by: Matrix) { this.#at = times(this.#at, by); }
  translate(x: number, y: number) { this.transform(1, 0, 0, 1, x, y); }
  scale(x: number, y: number) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(angle: number) { this.transform(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0); }

  beginPath() { this.#path = ''; }
  closePath() { this.#path += 'z'; }
  moveTo(x: number, y: number) { this.#path += `M${n(x)} ${n(y)}`; }
  lineTo(x: number, y: number) { this.#path += `L${n(x)} ${n(y)}`; }
  rect(x: number, y: number, w: number, h: number) { this.#path += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`; }
  /** Only whole circles. */
  arc(x: number, y: number, r: number) {
    this.#path += `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`;
  }
  /** Only the round corners of a box: straight sides, and turns to the right. */
  arcTo(x: number, y: number, x2: number, y2: number, r: number) {
    const [from, to] = [[Math.sign(x2 - x), Math.sign(y2 - y)], this.#turn(x2 - x, y2 - y)];
    this.lineTo(x - to[0] * r, y - to[1] * r);
    if (r > 0) this.#path += `A${n(r)} ${n(r)} 0 0 1 ${n(x + from[0] * r)} ${n(y + from[1] * r)}`;
  }
  /** The direction of the side before a turn to the right. */
  #turn(x: number, y: number): [number, number] { return [Math.sign(y), -Math.sign(x)]; }
  /** Nothing is drawn out of its place but the patterns, which fill the whole flyer. */
  clip() {}

  #where() {
    const [a, b, c, d, e, f] = this.#at;
    if (a === 1 && b === 0 && c === 0 && d === 1) return e === 0 && f === 0 ? '' : ` transform="translate(${n(e)} ${n(f)})"`;
    return ` transform="matrix(${[a, b, c, d].map((v) => Math.round(v * 1e4) / 1e4).join(' ')} ${n(e)} ${n(f)})"`;
  }
  fill(path?: string) { this.markup += `<path${this.#where()} fill="${this.fillStyle}" d="${path ?? this.#path}"/>`; }
  stroke(path?: string) {
    const round = this.lineCap === 'round' ? ' stroke-linecap="round" stroke-linejoin="round"' : '';
    this.markup += `<path${this.#where()} fill="none" stroke="${this.strokeStyle}" stroke-width="${this.lineWidth}"${round} d="${path ?? this.#path}"/>`;
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.markup += `<path${this.#where()} fill="${this.fillStyle}" d="M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z"/>`;
  }

  /** A line of text of a known width: with another font it is squeezed, and never cut. */
  line(text: string, x: number, y: number, width: number, spacing: number) {
    const { italic, weight, size, name } = readFont(this.font);
    const exact = [...text].every((letter) => place.has(letter));
    this.markup +=
      `<text${this.#where()} x="${n(x)}" y="${n(y)}" fill="${this.fillStyle}" font-family="${name === 'inter' ? 'Inter' : `flyer-${name}`},sans-serif" font-weight="${weight}" font-size="${n(size)}"` +
      (italic ? ' font-style="italic"' : '') +
      (spacing ? ` letter-spacing="${Math.round(spacing * 100) / 100}"` : '') +
      (exact ? ` textLength="${n(width + spacing)}" lengthAdjust="spacingAndGlyphs"` : '') +
      `>${escape(text)}</text>`;
  }
}
