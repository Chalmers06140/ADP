# Dry port seminar

Classroom submission form and TA dashboard for the Freight Transport Systems dry-port seminar.

## Seminar workflow

- Share [the student form](https://chalmers06140.github.io/ADP/) and [the public dashboard](https://chalmers06140.github.io/ADP/dashboard/). A group can select or create its terminal without signing in. While submissions are open, the group can select **Edit answers** in the original browser or use its **Private edit link** on another device.
- Open [TA controls](https://chalmers06140.github.io/ADP/ta/) with the TA password. Import an Excel workbook or download the template. Workbook imports publish the responses to both dashboards.
- Under Reset submissions, type `RESET` to remove submissions, groupings and terminals added during the seminar. The preset terminal list stays available.
- Copy the qualitative responses into your own ChatGPT conversation or group them manually. Paste the resulting JSON or tab-separated table in TA controls, preview its assignments, and publish to Services, advantages & disadvantages.

Student submissions and theme assignments live in the hosted database. The source and approximate reference pins live in this repository. Gateway connections, distances and throughput figures come from the groups. Texas Terminal remains unpinned until its location is supplied.

## Development and hosting

Use Node.js 24. Run `npm run dev` for a disposable local preview, `npm test` for API and comparison checks, and `npm run build` for the deployment bundle. Production uses the `DB` binding, migrations in `drizzle/`, and the secret `ATLAS_TA_PASSWORD` runtime setting. The development server uses an in-memory database and defaults to the development password `local-atlas`.

GitHub Pages publishes `/docs`. Run `npm run build:pages` after changing the web frontend. The backend stores submissions and handles TA authentication, import and reset.

Map data uses Natural Earth via World Atlas. The bundled Leaflet library is covered by `web/vendor/Leaflet-LICENSE.txt`.
