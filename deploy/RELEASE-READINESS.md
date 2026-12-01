# Tokrize: company release readiness — 2026-12-01

Status: **NOT OPEN FOR REAL COMPANY DATA**. Source changes and local tests do
not mean the complete service is deployed. The public site remains a demo.

## Latest live inspection — 2026-12-01, this review supersedes older infrastructure notes

- The configured domain is **tokrize.com** (with an e), not tokriz.com.
  HTTPS GET to tokrize.com returned the static simulation. Sites project
  `appgprj_6b0c95d0547881919954faa5a2248ab0` has published version 7, a 10-file
  archive, and points at the static demo build. The current manifest selects
  `dist/`, not the complete React application's `build/`.
- The current Cloudflare connection now exposes the **tokrize.com** zone and
  a **tokrize-service** Worker. The earlier assessment below is historical.
  Both `tokrize.com/api/*` and `www.tokrize.com/api/*` route to that Worker.
  `/api/health` returned `{ok:true,requests:true,login:true,stripe:true,paypal:false}`.
  This is evidence of a separate service, not of Flask activity synchronization,
  live billing functionality, or official Mobilic access. Worker binding names
  include D1, authentication, mail and payment settings; secret values were
  not read. Full deployed Worker source was not inspected.
- No official Mobilic integration exists in the reviewed GitHub code. The new
  `integrations/mobilic` adapter is preparatory; see `MOBILIC-INTEGRATION.md`
  for the application work and external acceptance still required.
- Cloudflare Containers read access returned an explicit Workers Paid plan
  requirement. No plan, hosting, DNS or existing Worker was changed.
- A separate-host full-stack deployment recipe now exists in `production/`.
  It is not a live deployment. It deliberately avoids replacing the existing
  root-domain Worker routes. Actual hosting access is still required.

## Earlier recorded state — 2026-12-01

- The independent Neon project `tokrize-production` (`polished-bonus-56833458`)
  exists in the Tokrize-owned Neon organization, in `aws-eu-central-1`.
- The production schema migrations were applied successfully through revision
  `9d1e4f7a2c6b` on the Tokrize branch. The database password was rotated after
  setup and is not stored in this repository.
- The public static Tokrize site is deployed at https://tokrize.com.
- No production Flask API, Redis service, Celery processes, or
  `api.tokrize.com` DNS record is currently live. Consequently real account
  creation, email activation, password reset, invitations, push delivery and
  scheduled reminders are not yet available on the public site.

## Earlier Cloudflare route assessment — superseded above

- The connected Cloudflare account exposes Workers resources belonging to
  HalaliWeb, not an independent Tokrize zone or Worker. No Cloudflare resource
  was created, changed, or deleted for this project.
- Read-only checks for Cloudflare Containers and Hyperdrive returned
  `403 Authentication error`. Workers alone cannot run this Flask application,
  its Redis broker, and its Celery processes.
- Do not deploy Tokrize into the HalaliWeb Cloudflare account. A separate
  Cloudflare account with the required product permissions and a Tokrize DNS
  zone, or an independent Linux/container host with Redis, is still required.

## Confirmed infrastructure blocker

The authenticated Infomaniak account's VPS list displayed “Vous n'avez aucun
VPS” on 2026-11-30. The domain dashboard showed external DNS management.
No independent application server has been provisioned, no contract has been
accepted, and no Tokrize DNS record has been changed. A domain and kSuite are
not evidence of an API server. An independent server/hosting account and its
actual access are still needed; do not use HalaliWeb infrastructure.

## Local recovery evidence

On 2026-12-01, the isolated synthetic pilot database was dumped and restored
into a separate temporary database. The restored copy reported Alembic revision
`9d1e4f7a2c6b`, 80 public tables, 7 synthetic users and 2 synthetic companies.
The temporary restore database was then removed. This proves the local backup
artifact was restorable; it does not prove a future production backup, remote
storage, encryption, retention policy or disaster-recovery time.

## Operator deployment sequence

1. Provision an isolated Linux application server with supported Python,
   PostgreSQL, Redis and a TLS reverse proxy. Restrict database and Redis to
   the private network. Do not publish the Windows local pilot.
2. Fetch the two personal repositories at reviewed commit IDs; install pinned
   dependencies. Resolve/test the API's declared Python 3.13 runtime before
   deployment: the local environment validated so far is Python 3.12.10.
3. Populate `production.env.example` privately. Set independently generated
   secrets, a valid Fernet TOTP key, persistent push keys and verified mail
   sender/contact addresses. No official-service credentials are included.
4. Run `python -m scripts.check_production` with that environment. This checks
   basic presence and selected unsafe settings only, not credentials, key
   validity, provider permissions, mail delivery or whole-system security.
5. Back up the database before running `flask --app app db upgrade`. On a new
   empty installation initialize reference/regulation data using reviewed seed
   procedures; never load synthetic pilot users into production.
6. Run the `web`, `worker`, `clock` and `workerexports` processes from `Procfile`
   under a process supervisor, with exactly one clock. The existing Docker
   Compose file is for development and is not a production deployment recipe.
7. Serve the frontend `build/` through HTTPS and route `/api/` to the backend,
   stripping the `/api` prefix. Preserve cookies. Do not use the pilot gateway
   as a production server. Test renewal of certificates and service restarts.
8. Verify outbound mail, activation, reset and invitation links with an
   authorized test mailbox, then Android and iPhone push delivery. Do not
   mistake dashboard entries for successful phone delivery.
9. Prove backup restoration in a separate database, isolate two test companies,
   verify employee access, manager access, exports and offline conflict handling.
10. Record deployment commit IDs, test evidence, backup/restore results and a
    rollback plan. Only then open a limited company pilot before broad use.

## Product and documentation still requiring verification

- Inspect rendered PDF exports after rebranding (source changes are not a
  visual PDF test); retain original licenses and copyright notices.
- Complete review of inherited certification/control language, legal help and
  DSFR assets. Internal scores must not imply state approval or accreditation.
- Provision independent mail-provider lists/templates where legacy remote IDs
  remain. Keep marketing/newsletter disabled until separately configured.
- Supply the operator's legal identity/address/registration details and actual
  hosting provider, processing locations, processors, retention schedule and
  support/incident procedures. Do not invent these in public notices.
- Agree data-processing responsibilities and terms with each company; supply
  employee information before real time tracking. CNIL guidance emphasizes
  proportionality, limited access and informing employees:
  https://www.cnil.fr/fr/acces-locaux-controle-des-horaires-au-travail
- Validate applicable working-time rules for each intended sector. The original
  transport rules are not automatically correct for all occupations.
- Complete real Android/iPhone, locked-screen, denied-permission, quiet-mode,
  offline/reconnect and missed-job/retry checks. Full-screen in-app reminders
  cannot be represented as guaranteed operating-system lock-screen takeovers.

No software test or string search guarantees legal compliance or store approval.
An independent review must use the actual company deployment and documents.


## Verification for the deployment/integration preparation change

- 24 isolated Python tests passed: official transport headers, sandbox default,
  explicit production gate, blocked redirects, revoked access, rate limits,
  invalid/partial responses, ambiguous writes without automatic retry, activity
  variables, and production configuration validation. These use mocked HTTP.
- `python -m compileall` passed for the new integration and connection probe.
- Full frontend build passed with Node 24.22.3 and pnpm 10.24.0, using the frozen
  lockfile. The vendor bundle is still large (2.14 MB gzip); lazy-loading and
  removal of unused inherited tools should be a separate measured improvement.
- Static demo packaging passed (9 files); no demo publication was performed.
- Compose YAML parsed, with API/Redis unexposed and migrations behind an explicit
  maintenance profile. Docker is unavailable in this review environment, so
  image build, Python 3.13 full API startup and live containers remain untested.
- Missing official credentials cause the read-only connection probe to exit
  without an API request. No official sandbox/production record was created.
- No real company data, paid plan, DNS routes or production deployment changed.
