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

## Languages

English is at the root and Spanish under `/es/`, with the same pages.

- `src/i18n/en.ts` and `src/i18n/es.ts` have all the texts. A test fails if a text is missing in one of them.
- `src/views` has each page once, with its language; `src/pages` and `src/pages/es` only choose it.
- A page sends to the browser only the sections of its own dictionary that its scripts use (`texts` in `Base.astro`).
- The legal pages are separate files in each language. The English ones prevail: change them first.
- A flyer can be in either language on any page, so its words are in `src/lib/flyer/content.ts`.

## Countries

`ACTIVE_COUNTRIES` in `src/lib/countries.ts` is the only list to change to open or close a country. The data of
Spain, the United Kingdom, Ireland and Cuba is ready; their regions are in `src/lib/regions.ts`.

- An event has `country`, the ISO code of two letters. Without it, the event is in the US.
- The page of a city is `/el-centro-ca/` in the US, and has the country before it elsewhere: `/mx/mexicali-bc/`.
  `citySlug` in Firestore is the same text without the first and the last slash. The region comes from a list, so it
  is always written the same.
- The time zone comes from the position on the map (`src/lib/timezones.ts`), with [tz-lookup](https://github.com/photostructure/tz-lookup)
  (CC0). `SAME_CLOCK` there joins zones with the same time. Governments change it: a test fails when that happens.
- `src/data/cities.json` has the names of large cities, to tell people that their country is not available yet.
  It comes from [GeoNames](https://www.geonames.org/) (CC BY 4.0); `scripts/make-cities.mjs` makes it again.
- `public/cities/*.json` has every town of each active country with its center, for "my city" (`src/lib/towns.ts`). The browser
  asks for the list of one country only when somebody chooses a city, asks for the events near them, or searches for a town
  without events, so that nobody else learns which one. `scripts/make-places.mjs` makes them again, also from GeoNames: run it
  after opening a country.

The flyer maker is in `src/lib/flyer`: `layout.ts` draws text and boxes on a canvas, `templates.ts` has the
ten templates, and `export.ts` makes the files. It runs in the browser and sends nothing; `draft.ts`
keeps the flyer half done in that browser for 30 days, and `framing.ts` says which part of a picture is seen, or that all of it is. `src/pages/pictures`
copies the pictures of upcoming events, because Firebase Storage does not let a canvas read them.

An event without a picture gets a flyer of its own: `cover.ts` draws a small one for the cards and the whole one for
its page, as SVG inside the HTML, with the same templates. `svg.ts` stands in for the canvas, and `widths.ts` has the
width of each letter, so that it works without a browser: make it again if a file of `public/fonts` changes. The colors
come from the id of the event. No file is made and nothing is saved.

## What users post

Events are published at once. The Cloud Functions, in the private repository, do the rest:

- `moderateEvent` hides an event that has something clearly unacceptable, or the 11th one of an account in 24 hours, and leaves a
  report with the reason `auto`. An admin shows it again or resolves the report in `/admin/`. The terms are in
  `functions/moderationConfig.js`.
- `deleteAccount` deletes the account of who calls it: `src/components/DeleteAccount.astro`, in `/delete-account`.

An admin blocks an organizer in `/admin/`. That is a document in `blocked_organizers`, and the rules of Firestore refuse what
that account tries to post or edit.

## From a flyer to an event

"Publish this event" in the flyer maker takes what was typed there to the form to post an event: `src/lib/flyer/to-event.ts`.
The flyer, in 4:5, waits in the browser (`keepImage` in `draft.ts`) and is uploaded only when the person publishes. Then the
draft goes to the new event (`giveDraft`), so that the maker opens with the same choices and the QR code.

## Seeing one's own changes

`forgetLive` in `src/lib/live.ts` runs after every change of an event. It leaves a mark in `localStorage`, which all the tabs
share: no copy of the events from before that mark is used, the lists that are open ask again (`onChange`), and for two hours the
lists show what changed without waiting for a button.

## The draft of the form

What somebody writes in the form to post an event stays in `localStorage` (`src/lib/form-draft.ts`) for seven days after its last change, with the
position of the pin: loading the page again or going to the flyer maker and back loses nothing. Publishing, "Start over" and
signing out delete it. Editing an event has no draft.

## Adding an event to a calendar

`src/lib/calendar.ts` writes an event as a calendar file (.ics), with its time zone explained in the file and, for an event of
several days that opens every day, a rule that repeats it. The events of the build have a real file, `/event/<slug>/calendar.ics`
(`src/lib/calendar-files.ts`); an event that is not in the build yet gets it from the browser. `tests/calendar.test.ts` reads
the files with ical.js, the calendar code of Thunderbird.

## Inside another app

When Facebook, Instagram, TikTok or another app shows the website inside itself, a bar at the top says how to open it in Safari or
Chrome: `inAppOf` in `src/lib/devices.ts`, which `src/layouts/Base.astro` writes into every page.

## Counting how the website is used

`src/lib/count.ts` adds one to counters of the day (`stats/2026-12-17` in Firestore, the day of UTC) and of each city seen that
day (`stats/2026-12-17/cities/el-centro-ca`). `src/lib/stats.ts` has the closed list of counters, which is also in
`firestore.rules` of the app's repository: anyone may add one to them, today or yesterday, and only an administrator reads them.
No cookie, no identifier, nothing about the person or the device. Not counted: browsers that send "Do Not Track" or "Global Privacy
Control", programs, administrators who are signed in, browsers where one chose "Don't count my visits", and copies of the website
that are not at its address. What is counted waits in `sessionStorage` and goes together: two seconds after the first page of a
visit, and when the person leaves. A visit writes one to three documents, and never more than six (`MAX_WRITES`). A sending that
fails is lost. The numbers are in `/admin/`, "Stats".

## The installed website

The website can be installed on a phone or a computer. `src/lib/manifest.ts` is what the browser reads, one for each language
with the same `id`, and `src/lib/install.ts` has the sheet that explains it, the bar with "Back" and "Home", and the notice of
no connection. iPhone never offers it: there the sheet has the steps.

`/sw.js` is `src/lib/service-worker.js`. Pages always come from the network; without one, the last home page opens, and
`/offline` in the place of the others. Files under `/_astro`, fonts and icons come from the copy. It ignores every other
website: Firestore, accounts, pictures and maps. Building again does not change it: only its code, a font or an icon does.

To remove it from every browser, set `SERVICE_WORKER_ENABLED` to `false` in `src/lib/site.ts` and deploy. `/sw.js` then deletes
the copies and itself the next time that each person opens the website. Do not just delete the file: the old one would stay.

## Events of several days

`startAt` is the first opening and `endAt` the last closing. `src/lib/clock.ts` tells from the clock whether it opens
every day at the same hours or does not close. `endDate` (the last day, at UTC midnight) is only there so that the lists
can ask for the events that began before; `date` and `time` are the first day, for the app.

When an event is joined to another one, add its id and its address to `src/lib/moved.ts`: they lead to the other.

`src/lib/near.ts` sorts events by distance and remembers a city in the browser; the position of a person is never sent. `src/lib/reports.ts` has the brake for reports of events, which go to the collection `reports`: anyone may write one, nobody's account goes with it, and only an admin reads them. Resolved ones are deleted after 90 days, when an admin opens `/admin/`.

A featured event is a published one whose `featuredUntil` (milliseconds) is in the future: `src/lib/featured.ts`. An admin sets it by hand in `/admin/`, which also writes an entry in the collection `featured_log`. `src/lib/featured-config.ts` has the price, the Payment Link of Stripe and the switch to sell them. While it is off, the pages under `/feature/` are not built, and `scripts/verify-dist.mjs` checks that nothing links to them. To sell: create the Payment Link, publish the legal texts, put its URL in that file, and turn on `FEATURED_SALES_ENABLED`.

`.github/workflows/deploy.yml` checks every push, and deploys `main`: on every push, by hand, and about every hour. GitHub skips most scheduled runs, so each deploy also starts `next-rebuild.yml`, which waits on the 60-minute timer of the environment `rebuild-timer` and starts the next one.

`index.html`, `privacy.html`, `CNAME` and `.nojekyll` in the root are the previous site. They keep it
online while GitHub Pages publishes from the branch, and can be deleted once
Settings > Pages > Source is "GitHub Actions". The new site does not use them.
