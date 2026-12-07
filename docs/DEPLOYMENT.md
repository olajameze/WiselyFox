# Deployment

## Vercel

1. Connect repository
2. Set environment variables from `.env.example`
3. Set `DATABASE_URL` to a hosted **PostgreSQL** connection string (Neon, Supabase, Vercel Postgres, RDS, etc.)
4. Apply database migrations with `npm run db:migrate:deploy` as a release step before deploying the application. `npm run build` generates Prisma Client and runs `next build`; it does not apply migrations.

## Neon (production database)

Recommended production database. Setup:

1. Create a project at [neon.tech](https://neon.tech) (free tier is enough for the family pilot).
2. Neon gives you **two connection strings** per branch — use the right one in each place:

   | Where | Which string | Why |
   |-------|--------------|-----|
   | Vercel `DATABASE_URL` (app runtime) | **Pooled** string ending in `-pooler` | The app opens many short-lived connections from serverless functions; the pooler (PgBouncer) prevents connection-limit errors. |
   | Running migrations from your machine | **Direct** (non-pooled) string | `prisma migrate deploy` needs a direct connection; pooled endpoints can break statement-based migrations. |

3. Create the schema from your machine:

   ```powershell
   $env:DATABASE_URL = "postgresql://USER:PASSWORD@ep-xxx-xxx.REGION.aws.neon.tech/DBNAME?sslmode=require"
   npx prisma migrate deploy
   npm run db:seed   # optional: demo accounts + curriculum
   ```

4. Set the **pooled** string in Vercel → Settings → Environment Variables:

   ```env
   DATABASE_URL="postgresql://USER:PASSWORD@ep-xxx-xxx-pooler.REGION.aws.neon.tech/DBNAME?sslmode=require"
   ```

   Note the `-pooler` host. Always include `?sslmode=require`.

5. Redeploy after changing variables. If sign-up/sign-in returns "could not create your account", check Vercel logs — a `Can't reach database server` error means `DATABASE_URL` is wrong or still a placeholder.

### Neon via Vercel integration (alternative)

Vercel → Storage → Marketplace → Neon → Connect creates the database and sets `DATABASE_URL` automatically. You may still need to expose the direct (non-pooled) URL as a separate variable (e.g. `DIRECT_DATABASE_URL`) for local migrations.

## Database migrations

Initial schema lives in `prisma/migrations/20250707120000_init/`.

| Environment | Command |
|-------------|---------|
| Local (Docker Postgres) | `docker compose up -d postgres` then `npm run db:migrate:deploy` |
| Production / CI | `npm run db:migrate:deploy` (included in `npm run build`) |
| New schema changes (dev) | `npm run db:migrate` |

Run `npm run db:seed` only in local/test environments to load curriculum and demo accounts. Production seeding is blocked.

### Private tutor verification documents

1. Create a **separate private Vercel Blob store**. Do not change the existing public store used for tutor profile photos.
2. Connect the private store to the project in every environment. For Vercel OIDC, set `TUTOR_DOCUMENTS_BLOB_STORE_ID` to that store's ID; Vercel supplies the rotating OIDC token. For local development, set `TUTOR_DOCUMENTS_BLOB_READ_WRITE_TOKEN` to a read-write token for the private store.
3. Keep `BLOB_READ_WRITE_TOKEN` (or its existing public-store OIDC connection) configured for public profile photos.
4. Deploy the schema migration, then run `npm run docs:migrate-private` once with access to the existing public store and the new private store. The script moves pending/recent CV, photo-ID, and proof-of-address files to private storage, deletes files already past retention, removes obsolete DBS files, and clears old public URL fields. It supports legacy Vercel public Blob URLs; unsupported local/custom URLs are reported and left untouched for manual handling.
5. Confirm the script completes without failures before treating the deployment as safeguarded. Do not expose production credentials in logs or source control.

## Super admin (production)

Set `SUPERADMIN_EMAILS` to comma-separated parent account emails that should receive super-admin access:

```env
SUPERADMIN_EMAILS="you@yourdomain.com,ops@yourdomain.com"
```

Matching accounts are promoted on sign-up/sign-in and the change is audit-logged. Keep the seeded `admin@wiselyfox.test` for local dev only.

## Support contacts (production)

```env
SUPPORT_EMAIL="support@yourdomain.com"
PILOT_COORDINATOR_EMAIL="pilot@yourdomain.com"
PILOT_FEEDBACK_URL="https://forms.example.com/wiselyfox-pilot"
```

Shown on `/support`, `/privacy`, and parent Settings.

## Cron

Vercel Cron invokes `/api/cron/trial-reminders` and `/api/cron/tutor-document-retention`. Set `CRON_SECRET`; Vercel sends it as the bearer authorization header. Tutor-document retention runs daily, so files become eligible 48 hours after approval, rejection, or suspension and may be deleted up to about 72 hours after that decision.

## Stripe webhooks

Configure `/api/webhooks/stripe` to receive Stripe Connect events for connected accounts,
including `payment_intent.succeeded` and `payment_intent.payment_failed`. Set that endpoint's
signing secret in `STRIPE_WEBHOOK_SECRET`. Tutor bookings use direct charges, so platform-only
events are not sufficient to update booking payment status.

Deploy the direct-tutor-charges migration before accepting bookings. It adds pending/failed/paid
states, changes progress sharing to opt-in, and revokes historical booking-derived tutor access
until a parent grants access again. New bookings require full payment upfront; the migration
disables tutor deposit settings. Existing deposit bookings remain historical records for
reconciliation and are not converted. Refund requests are handled directly by tutors; WiselyFox
does not process or track refunds. Do not re-enable deposits until balance and cancellation rules
are defined.
