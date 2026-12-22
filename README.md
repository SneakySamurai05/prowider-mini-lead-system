# Prowider Mini Lead Distribution System
Next.js/React + PostgreSQL, TypeScript, pg, Zod. Evaluation demo, not a production lead marketplace. Use fictional test data only. AI was used to assist with implementation and verification. Review and understand every component before representing your work to an evaluator.

## Run
1. Create a fresh PostgreSQL database (Neon Free is suitable). Copy .env.example to .env.local and supply DATABASE_URL; set strong, unique WEBHOOK_SECRET, SESSION_SECRET and TEST_ADMIN_PASSWORD (12+ characters). Never commit secrets.
2. npm ci
3. node --env-file=.env.local --import tsx scripts/setup.ts
4. npm run dev; http://localhost:3000

## Deployment
Use your own Vercel Hobby account and PostgreSQL Free database for a personal evaluation demo. Set all four environment variables in the project's server-side Production settings. Run the setup command against the intended isolated demo database, build, deploy, then verify the stable production URL. Share the evaluator password privately, never in the public repository. No actual payment gateway or email delivery is implemented: these are simulations per assignment.

## API
- POST /api/leads: customerName, mobile, city, serviceId (1–3), description; returns 201 allocated/pending, or 409 duplicate.
- POST /api/auth/login: password; sets 8-hour HttpOnly SameSite=Strict signed evaluator cookie; Secure on production.
- GET /api/dashboard?search=&service=0&page=1: login required. Providers, quotas, search/filter/paginated received leads and pending allocations. Dashboard polls at 3-second intervals.
- POST /api/subscribe: evaluator session, providerId 1–8; creates pending simulated payment.
- POST /api/webhook/payment-success: eventId, paymentId, status(success|failed), X-Webhook-Signature HMAC-SHA256 hex of exact raw body. Invalid signature 401; duplicate recognized without resetting quota.
- POST /api/test-tools: authenticated evaluator operations, action and optional providerId/serviceId.

## Design
PostgreSQL tables services, providers, provider_services, quotas (month in IST), rotations, leads, assignments, notifications, payments and webhook_events. Database uniqueness enforces mobile/service, lead/provider, and webhook event ID. All allocation/payment mutations serialize through transaction-scoped advisory lock; chosen providers, quota increments, rotation cursor and all three assignment rows commit atomically or roll back. Mandatory providers cannot be bypassed. A pending lead holds no partial assignments. Round-robin scans from persisted cursor, skipping inactive/exhausted providers and only advances on success. Subscriptions reset quota once per successful payment as explicitly requested; failed or duplicate events do not change it. Recovery retries pending allocation with the same rules; notifications are simulated, failed transport recorded, retries update existing row only. A new month's quota is independent of prior history.

## Verification
npm run typecheck; npm run build. Integration tests require an isolated real PostgreSQL test server at 127.0.0.1. They truncate only that isolated database. Never run tests against production. TEST_ADMIN_PASSWORD, SESSION_SECRET and WEBHOOK_SECRET must be set. Test script checks concurrent submissions, database uniqueness, three-or-zero assignment, fairness, quota, signed webhook idempotency, recovery and notification retry.

## Limits
Public enquiry is an evaluation demo, not meant to collect real customer PII; dashboard and test actions require evaluator credentials. For production, add rate limiting, properly provisioned provider accounts/roles, real notification provider integration and an outbox worker, audit retention and operational monitoring.

### Reproduce isolated local checks
After installing dependencies, run `node --import tsx scripts/local-test.ts` to start a fresh actual PostgreSQL server and run integration tests. Run `npm run build` and `node --import tsx scripts/http-smoke.ts` for the production Next.js HTTP smoke. Embedded PostgreSQL is used only in these temporary tests; deployed data uses hosted PostgreSQL. Tests passed against PostgreSQL 19 in the isolated environment.
