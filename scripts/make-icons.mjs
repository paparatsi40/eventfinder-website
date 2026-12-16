// Draws the icons and the sharing picture in public/ from src/lib/brand.ts. Run it after
// changing the brand, and commit the result: node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { COLORS, MARK, SMALL_MARK } from '../src/lib/brand.ts';

const svg = (size, content, background = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${background}${content}</svg>`;
const full = svg(192, MARK);
const small = svg(16, SMALL_MARK);
const png = (source, size) => sharp(Buffer.from(source), { density: 1200 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

// Browsers draw this one at any size: below 24 px it changes to the simple mark.
writeFileSync(
  'public/favicon.svg',
  svg(192, `<style>.s{display:none}@media(max-width:23px){.s{display:block}.f{display:none}}</style><g class="f">${MARK}</g><g class="s" transform="scale(12)">${SMALL_MARK}</g>`),
);

// An .ico is a list of pictures, which may be PNG.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((s) => png(s === 16 ? small : full, s)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(size, at);
  head.writeUInt8(size, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync('public/favicon.ico', Buffer.concat([head, ...images]));

writeFileSync('public/icon-192.png', await png(full, 192));
writeFileSync('public/icon-512.png', await png(full, 512));
// iOS puts black behind transparent corners.
const tile = `<rect width="232" height="232" fill="${COLORS.paper}"/>`;
writeFileSync('public/apple-touch-icon.png', await png(svg(232, `<g transform="translate(20 20)">${MARK}</g>`, tile), 180));
console.log(['favicon.svg', 'favicon.ico', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].map((f) => `${f} ${readFileSync(`public/${f}`).length} B`).join('\n'));
