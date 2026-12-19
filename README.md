# Reaction-Time Study Portal (Light vs. Sound)

**Status: Stage 1 of 3.** Database + participant flow are done. The researcher dashboard, diagnostics page, seed data and full setup guide come in Stages 2–3.

- Study settings and placeholder texts: `src/config/study.ts` (search for `TODO: replace`)
- Database migration: `supabase/migrations/0001_init.sql`
- Run locally: `npm install`, then `npm run dev` and open http://localhost:3000 (works in demo mode with no keys, nothing is saved)
- Unit tests: `npm test` · End-to-end tests: `npm run e2e`
