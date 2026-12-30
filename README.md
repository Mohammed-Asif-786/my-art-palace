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

## Optional Supabase PostgreSQL backend
D1 remains the default. The optional backend retains managed Sites sign-in and private R2 reference images. Only the server calls the Supabase Data API. The palace schema is private with RLS enabled. A restricted function handles each operation and enforces account ownership. New Supabase users are customers. There is no automatic first-user admin grant on this path.

1. Use a dedicated development project with Data API enabled. Apply the SQL in supabase/migrations once. Never run tests/postgres.sql in a hosted project.
2. Before changing providers, pause writes and reconcile existing D1 rows in users, orders, events and progress, preserving trusted IDs and R2 keys. Convert timestamps to UTC, recalled to boolean and advance the event identity after importing explicit IDs. Check row counts and roles. For a fresh database, assign the verified owner's Sites ID the admin role through a trusted SQL session.
3. Configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and a server-only random 256-bit PALACE_WORKER_TOKEN. Store only its SHA-256 fingerprint in palace.worker_access. Configure the token as a secret in the hosting environment. Set DATABASE_PROVIDER=supabase only after preparing data and access. Missing configuration fails closed. No key belongs in browser code, chat or Git.
4. Confirm account role, order visibility, history and progress. A failed upload confirmation can leave an orphan image. Reconcile against photo_key before cleanup. Before rollback, reconcile new writes back into D1. Setting DATABASE_PROVIDER=d1 changes routing only and does not synchronize data.

Practice in the Supabase SQL editor with a read-only query that returns no contact information.

```sql
select status, count(*) as commissions
from palace.orders
group by status;
```
