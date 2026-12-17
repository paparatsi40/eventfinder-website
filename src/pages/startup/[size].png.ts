// What iPhone and iPad show while the installed website opens: the stamp, on the color of the page.
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { COLORS, MARK } from '../../lib/brand.ts';
import { STARTUPS, type Startup } from '../../lib/devices.ts';

export const getStaticPaths = () => STARTUPS.map((x) => ({ params: { size: x.size }, props: x }));

export const GET: APIRoute = async ({ props }) => {
  const { width, height } = props as Startup;
  const size = Math.round(Math.min(width, height) * 0.34);
  const mark = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 192 192">${MARK}</svg>`)).png().toBuffer();
  const image = await sharp({ create: { width, height, channels: 3, background: COLORS.paper } })
    .composite([{ input: mark }])
    .png({ palette: true, colours: 32, compressionLevel: 9 })
    .toBuffer();
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/png' } });
};
