// Patterns behind the text of the flyers.
import { mix } from '../color.ts';

/** "band" is drawn by the sports template. */
export type Background = 'plain' | 'band' | 'dots' | 'stripes' | 'rays' | 'grid' | 'confetti';

export const BACKGROUND_NAMES: Record<Background, string> = {
  plain: 'Plain', band: 'Band', dots: 'Dots', stripes: 'Stripes', rays: 'Rays', grid: 'Grid', confetti: 'Confetti',
};

/** So close to the color behind that the text reads the same; tests/flyer.test.ts checks it. */
export const patternColor = ({ back, ink }: { back: string; ink: string }): string => mix(back, ink, 0.08);

/** Numbers that look random, but are always the same. */
function scatter(): () => number {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

export function pattern(
  ctx: CanvasRenderingContext2D, kind: Background, color: string, x: number, y: number, w: number, h: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (kind === 'dots') {
    ctx.beginPath();
    for (let row = 0; row * 18 < h + 18; row++) {
      for (let col = 0; col * 18 < w + 18; col++) {
        const [cx, cy] = [x + col * 18 + (row % 2) * 9, y + row * 18];
        ctx.moveTo(cx + 3.5, cy);
        ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  } else if (kind === 'stripes') {
    ctx.lineWidth = 14;
    for (let at = -h; at < w; at += 40) {
      ctx.beginPath();
      ctx.moveTo(x + at - 10, y + h + 10);
      ctx.lineTo(x + at + h + 10, y - 10);
      ctx.stroke();
    }
  } else if (kind === 'rays') {
    const [cx, cy, far] = [x + w / 2, y + h * 0.42, w + h];
    for (let i = 0; i < 12; i++) {
      const [from, to] = [(i * Math.PI) / 6, (i * Math.PI) / 6 + Math.PI / 12];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(from) * far, cy + Math.sin(from) * far);
      ctx.lineTo(cx + Math.cos(to) * far, cy + Math.sin(to) * far);
      ctx.fill();
    }
  } else if (kind === 'grid') {
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let at = 0; at < Math.max(w, h); at += 30) {
      ctx.moveTo(x + at, y);
      ctx.lineTo(x + at, y + h);
      ctx.moveTo(x, y + at);
      ctx.lineTo(x + w, y + at);
    }
    ctx.stroke();
  } else if (kind === 'confetti') {
    const next = scatter();
    for (let i = 0; i < (w * h) / 2600; i++) {
      ctx.save();
      ctx.translate(x + next() * w, y + next() * h);
      ctx.rotate(next() * Math.PI);
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-9, -3, 18, 6);
      ctx.restore();
    }
  }
  ctx.restore();
}
