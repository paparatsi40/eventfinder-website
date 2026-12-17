// What a phone needs to install the website. One for each language: the installed app opens in it.
import { localPath, textsOf, type Lang } from '../i18n/index.ts';
import { COLORS } from './brand.ts';
import { NEAR_SHORTCUT, SITE_NAME } from './site.ts';

const png = (name: string, size: number, purpose = 'any') =>
  ({ src: `/${name}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });

export function manifestOf(lang: Lang) {
  const tr = textsOf(lang);
  const to = (path: string) => localPath(path, lang);
  return {
    // The same in both languages: it is one app, and changing the language does not install another.
    id: '/',
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: tr('page.homeDescription'),
    lang,
    dir: 'ltr',
    start_url: to('/'),
    scope: '/',
    display: 'standalone',
    theme_color: COLORS.white,
    background_color: COLORS.paper,
    icons: [192, 512].flatMap((size) => [png('icon', size), png('icon-maskable', size, 'maskable')]),
    shortcuts: [
      { name: tr('page.post'), url: to('/post-your-event/'), icons: [png('shortcut-post', 96)] },
      { name: tr('page.nearMe'), url: to(`/?${NEAR_SHORTCUT}`), icons: [png('shortcut-near', 96)] },
      { name: tr('page.makeFlyer'), url: to('/flyer-maker/'), icons: [png('shortcut-flyer', 96)] },
    ],
  };
}

export const manifestResponse = (lang: Lang) =>
  new Response(JSON.stringify(manifestOf(lang)), { headers: { 'Content-Type': 'application/manifest+json' } });
