# Sight or Sound

A short web study: do people react at a different speed to a light than to a sound?
Participants open a link on a phone, tablet or laptop. Results go to a private Google Sheet.

## How it fits together

- **Website:** plain files hosted on GitHub Pages (the `gh-pages` branch).
- **Results:** `google-apps-script/Code.gs` runs inside the study's Google Sheet and only adds rows. Nothing can be read back through its web address.
- **Study settings and all texts:** `src/config/study.ts`.

## Connect the Google Sheet

1. Open the Sheet, then **Extensions > Apps Script**.
2. Delete what is there, paste all of `google-apps-script/Code.gs`, and save.
3. **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Allow access when Google asks.
4. Copy the web address ending in `/exec` into `dataUrl` in `src/config/study.ts`.

If you change `Code.gs` later: **Deploy > Manage deployments > Edit > New version**, so the address stays the same.

## Work on it

- `npm install`, then `npm run dev` and open http://localhost:3000
- `npm test` (logic) and `npm run e2e` (full participant runs)
- `BASE_PATH=/sight-or-sound npm run build` creates the website in `out/`

With an empty `dataUrl` the study runs as a demo and saves nothing.
