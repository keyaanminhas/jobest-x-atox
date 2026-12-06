# Deploy Jobest on Vercel

1. Import the repository in Vercel and set the project root to `frontend`. Use the Next.js framework preset and the default install and build commands.
2. For an all-Vercel deployment, deploy FastAPI as a separate Vercel project from the `backend` directory after completing the backend migration below.
3. Set `BACKEND_INTERNAL_ORIGIN` in Vercel to the backend origin, for example `https://api.example.com`. Set it for Preview too if previews will be built. Leave `NEXT_PUBLIC_API_BASE_URL` unset so the browser uses same-origin API and health routes.
4. Set `FRONTEND_APP_URL` on the backend to the deployed frontend URL used by public application links. Keep Gemini and JWT credentials on the backend host.
5. After deployment, open `/health` on the frontend, sign in, and verify `/reports`, a public application link, a Copilot turn, and a candidate analysis. Test a long Copilot turn separately because Vercel enforces its own external rewrite limits.

The original Reports screen is the default at `/reports`. The alternate dashboard is at `/reports/analytics`.

## Backend migration

1. Identify the authoritative local SQLite database and keep a backup. Use a dedicated Supabase project and its TLS-enabled session-pooler connection for the one-off migration.
2. Set `DATABASE_URL` and `JOBEST_RESUME_STORAGE=postgres` on the backend. Run `python migrate_sqlite_to_postgres.py <sqlite-path>` from `backend` with those same settings. The utility checks PDF digests, imports the PDFs into a private Postgres table, preserves row IDs, and blocks public Data API access to the imported tables.
3. Set the backend-only `JOBEST_WORKER_SECRET`. Configure Supabase Cron to POST to the backend deployment's `/api/internal/analysis-worker` every minute, with `Authorization: Bearer <JOBEST_WORKER_SECRET>`. Store the secret in Supabase Vault. The worker claims one Postgres-backed run at a time and can reclaim interrupted work after eight minutes. Verify a queued analysis completes across function invocations before cutover.
4. Configure backend secrets in the backend Vercel project and set `BACKEND_INTERNAL_ORIGIN` in the frontend project to the backend deployment URL. Use the assigned Vercel domain until the custom domain is ready.

Postgres initialization, private PDF storage, and the worker endpoint are available. Supabase Cron must be connected to the deployed worker. Public applications return once the PDF and queued triage record are saved. Each hosted worker tick processes up to one queued triage before checking the full-analysis queue. Locally, the server drains triage in the background. The older JSON-file demo endpoints use temporary files on Vercel and have no persistence guarantee.

Use the Supabase session pooler with TLS for the backend as well. Vercel invocations open short-lived connections without an application-side connection pool. Keep the original SQLite workspace and its PDFs available until the hosted login, resume download, and analysis flow have been verified.
