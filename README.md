# geteventfinder.com

Static site built with Astro. Events are read from the public Firestore REST API at build time.

    npm ci
    npm run check && npm test
    npm run build && npm run verify

Build with sample events:

    EVENTS_FIXTURE=tests/fixtures/events.json npx astro build --outDir dist-fixture

`.github/workflows/deploy.yml` deploys on every push to `main`, by hand, and every hour.

`index.html`, `privacy.html`, `CNAME` and `.nojekyll` in the root are the previous site. They keep it
online while GitHub Pages publishes from the branch, and can be deleted once
Settings > Pages > Source is "GitHub Actions". The new site does not use them.
