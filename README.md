# Asif's Art Palace — Studio and Academy

This branch preserves Asif's art and the gallery's pricing. The existing main branch and Vercel production deployment are unchanged.

## Run and learn
- `npm test` runs the API with an isolated SQLite database and in-memory object storage.
- `npm run dev` opens a local-only development server (port 3000 by default), using a synthetic identity and an in-memory database. Data resets when the process stops.
- `npm run build` packages the site; a missing hosting manifest produces a local-only artifact. Deployment requires the actual managed hosting manifest.
- `index.html`, `styles.css`, `script.js`: gallery, search, filters, accessible dialog, live price estimate and commission form.
- `studio.html`, `studio.js`: authenticated requests and administrator status changes.
- `academy/`: all 200 concepts, 20 chapters, each with a concrete project-related task, memory game, nine interactive workshops.
- `worker/api.mjs`: HTTP API, private authenticated user identity, permissions, validation, rate limiting, SQL transactions and file access.
- `drizzle/0000_studio.sql`: schema for users, orders, activity and progress.

## Deployment and safety
The live development preview is a private managed Sites deployment. The Worker expects trusted `oai-authenticated-user-id` and email headers supplied by the Sites authentication boundary, a D1 binding named DB, and an R2 binding named BUCKET. The first authenticated visitor becomes administrator **only because the initial preview is owner-only**. Visit My studio while it is owner-only to initialize that role. Later authenticated visitors are customers. Never expose this adapter directly to untrusted requests or make the preview public before establishing administrator identity and reviewing access policies. To deploy on Vercel, implement a trusted Vercel-compatible authentication provider, database and private file storage adapter; do not trust identity headers supplied by the browser.

The branch preview stores practice requests and sample reference photos. It sends no real payments, emails, WhatsApp messages or Google Apps Script submissions. The branch's root can also be served as static HTML, but API functionality is only available in the configured managed backend. Use sample contact details and photos while learning. Production launch still needs a reviewed external authentication choice, order notification delivery, product policies, retention and deletion workflows, and a security and privacy review. Advanced framework, cloud and AI topics are isolated learning exercises or research tasks, not installed production dependencies. No paid model/service credentials are included.

The original rates and artwork are retained from main; client ratings/testimonials are existing owner-provided text and have not been independently verified.
