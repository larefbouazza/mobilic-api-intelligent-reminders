# Isolated full-application deployment

This is a prepared deployment recipe, **not an executed deployment**. Docker
is required. The Python 3.13 dependency lock must build successfully before use.
Do not replace tokrize.com's current `/api/*` Worker: it serves a different
account/request/payment service. It is not the Flask API in this repository.
Start this application on a separate hostname such as `app.tokrize.com` after
provisioning a host. Do not mix the two login stores or payment credentials.

1. Check out the reviewed frontend and API revisions. In the frontend run
   `npx --yes pnpm@10.24.0 install --frozen-lockfile` and
   `npx --yes pnpm@10.24.0 build`. Use **build/**, never the demo **dist/**.
2. Copy `../production.env.example` to `runtime.env` in this directory (ignored
   by Git). Set FRONTEND_URL to the full-app HTTPS origin, independent secrets,
   the dedicated PostgreSQL connection (TLS for a remote DB), mail and VAPID
   settings. Set CELERY_BROKER_URL=redis://redis:6379/0. Keep database and broker
   inaccessible from the public Internet. Do not reuse the development seed.
3. Set APP_DOMAIN and TOKRIZE_FRONTEND_BUILD in the operator shell. The latter
   must be an absolute path to the built frontend. Point only that app hostname
   to the provisioned server. Existing root-domain DNS/Worker routes stay intact.
4. From this directory: `docker compose build`. It installs the checked-in
   Pipfile.lock, not a freshly resolved dependency set. Run checks:
   `docker compose run --rm --no-deps web python -m scripts.check_production`.
5. Back up the dedicated database, verify its identity and take a restore point.
   Run migrations once: `docker compose --profile maintenance run --rm migrate`.
   Initialize required reference/regulation data on a new database using the
   reviewed seed procedure. Never load pilot users into production.
6. Run `docker compose up -d web worker exports clock proxy`.
   Run exactly ONE clock instance. Caddy obtains/renews TLS; ports 80/443 must
   be reachable. Test local login, refresh, registration/activation, reset,
   invitations, cross-company isolation, exports, worker delivery and phone push.
7. Complete the integration in `../MOBILIC-INTEGRATION.md`. Do not describe local
   records or a successful HTTP health response as official synchronization.
8. Test a backup restore separately. On rollback use the previously built API
   image and frontend revision. Do not auto-downgrade database migrations;
   assess schema compatibility before rollback.

No existing database, DNS record, paid plan or Worker is modified by this recipe.
