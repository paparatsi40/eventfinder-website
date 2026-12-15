import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://geteventfinder.com',
  output: 'static',
  // "preserve" keeps privacy.astro as privacy.html, which GitHub Pages serves at
  // both /privacy and /privacy.html, while folders with index.astro keep their
  // trailing-slash URLs.
  build: { format: 'preserve' },
  trailingSlash: 'ignore',
});
