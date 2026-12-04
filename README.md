# Dry Port Atlas

Classroom submission form and TA dashboard for the Freight Transport Systems dry-port seminar.

## Seminar workflow

- Share [the student form](https://chalmers06140.github.io/ADP/) and [the public dashboard](https://chalmers06140.github.io/ADP/dashboard/). A group can select or create its terminal without signing in. The original browser can update its response while intake is open.
- Open [TA controls](https://dry-port-atlas.captivatingaisle2.chatgpt.site/dashboard) with the TA account. Import an Excel workbook or download the template. Imported responses are private unless you choose to show them on the public dashboard.
- Under Reset submissions, type `RESET` to remove submissions, groupings and terminals added during the seminar. The preset terminal list stays available.
- Copy the qualitative responses into your own ChatGPT conversation or group them manually. Paste the resulting JSON or tab-separated table in TA controls, preview its assignments, and publish to the Themes tab.

Student submissions and theme assignments live in the hosted database. The source and approximate reference pins live in this repository. Gateway connections, distances and throughput figures come from the groups. Texas Terminal remains unpinned until its location is supplied.

## Development and hosting

Use Node.js 24. Run `npm run dev` for a disposable local preview, `npm test` for API and comparison checks, and `npm run build` for the deployment bundle. Production uses the `DB` binding, migrations in `drizzle/`, and the `ATLAS_TA_EMAIL` runtime setting. Sites dispatch supplies the verified identity used by the dashboard. The development server simulates a TA locally and uses an in-memory database.

GitHub Pages publishes `/docs`. Run `npm run build:pages` after changing the web frontend. The backend stores submissions and handles TA authentication, import and reset.

Map data uses Natural Earth via World Atlas. The bundled Leaflet library is covered by `web/vendor/Leaflet-LICENSE.txt`.
