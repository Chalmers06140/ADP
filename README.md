# Dry Port Atlas

Classroom submission form and TA dashboard for the Freight Transport Systems dry-port seminar.

## Seminar workflow

- Share `/submit` with students. One group submits for each assigned terminal. The original browser can update its response while intake is open.
- Open `/dashboard` with the TA account. Use the map, compare cases side by side, and open or close submissions under TA controls.
- Copy the qualitative responses into your own ChatGPT conversation or group them manually. Paste the resulting JSON or tab-separated table in TA controls, preview its assignments, and publish to the Themes tab.

Student submissions and theme assignments live in the hosted database. The source and approximate reference pins live in this repository. Gateway connections, distances and throughput figures come from the groups. Texas Terminal remains unpinned until its location is supplied.

## Development and hosting

Use Node.js 24. Run `npm run dev` for a disposable local preview, `npm test` for API and comparison checks, and `npm run build` for the deployment bundle. Production uses the `DB` binding, migrations in `drizzle/`, and the `ATLAS_TA_EMAIL` runtime setting. Sites dispatch supplies the verified identity used by the dashboard. The development server simulates a TA locally and uses an in-memory database.

GitHub Pages can publish the static entry page in `/docs` if enabled. The linked application host serves the student form, protected dashboard and live submission API.

Map data uses Natural Earth via World Atlas. The bundled Leaflet library is covered by `web/vendor/Leaflet-LICENSE.txt`.
