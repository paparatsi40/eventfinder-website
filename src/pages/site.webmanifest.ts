import type { APIRoute } from 'astro';
import { COLORS } from '../lib/brand.ts';
import { SITE_NAME } from '../lib/site.ts';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      name: SITE_NAME,
      short_name: SITE_NAME,
      start_url: '/',
      display: 'browser',
      theme_color: COLORS.white,
      background_color: COLORS.paper,
      icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
    }),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
