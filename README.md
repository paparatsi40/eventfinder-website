# geteventfinder.com

Static site built with Astro. Events are read from the public Firestore REST API at build time.

    npm ci
    npm run check && npm test
    npm run build && npm run verify

Build with sample events:

    EVENTS_FIXTURE=tests/fixtures/events.json npx astro build --outDir dist-fixture

The look (colors, fonts, spaces, one color per type of event) is in `src/lib/brand.ts`. After changing
it, run `node scripts/make-icons.mjs` to redraw the icons. Fonts are served from `public/fonts`, under
the SIL Open Font License.

`.github/workflows/deploy.yml` checks every push, and deploys `main`: on every push, by hand, and every hour.

`index.html`, `privacy.html`, `CNAME` and `.nojekyll` in the root are the previous site. They keep it
online while GitHub Pages publishes from the branch, and can be deleted once
Settings > Pages > Source is "GitHub Actions". The new site does not use them.
