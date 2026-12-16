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

The flyer maker is in `src/lib/flyer`: `layout.ts` draws text and boxes on a canvas, `templates.ts` has the
ten templates, and `export.ts` makes the files. It runs in the browser and saves nothing. `src/pages/pictures`
copies the pictures of upcoming events, because Firebase Storage does not let a canvas read them.

`.github/workflows/deploy.yml` checks every push, and deploys `main`: on every push, by hand, and about every hour. GitHub skips most scheduled runs, so each deploy also starts `next-rebuild.yml`, which waits on the 60-minute timer of the environment `rebuild-timer` and starts the next one.

`index.html`, `privacy.html`, `CNAME` and `.nojekyll` in the root are the previous site. They keep it
online while GitHub Pages publishes from the branch, and can be deleted once
Settings > Pages > Source is "GitHub Actions". The new site does not use them.
