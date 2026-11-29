# Mobilic — Intelligent reminders (experimental)

This directory documents the opt-in intelligent reminder foundation added on
the `feature/intelligent-work-reminders` branch. It is deliberately disabled
by default and does not replace Mobilic's activity, regulation, QR, control,
authentication, or offline mutation flows.

## What is included

- A deterministic scheduling engine in `app/domain/intelligent_reminders.py`.
- Company-scoped settings and an auditable event table.
- Idempotency keys so a retry cannot create duplicate reminder events.
- Three optional Web Push icon actions for worker reminders, each opening the
  original Mobilic flow.
- Manager escalations are addressed to active company administrators and carry
  the worker name plus a safe link to the manager area.
- Manager settings and a first audit view in the frontend repository.
- Reversible migration:
  `migrations/versions/9d1e4f7a2c6b_add_intelligent_notification_foundation.py`.

The legal deadline is an input from Mobilic's existing regulation layer. A
manager cannot configure a legal threshold, and a reminder never writes or
closes an activity automatically.

## Local test prerequisites

The supported local test stack is PostgreSQL, Redis, Python and Node. The
commands below use only loopback services and synthetic test data.

```powershell
$env:MOBILIC_ENV = "test"
$env:DATABASE_URL = "postgresql://mobilic@127.0.0.1:55432/mobilic-test"
$env:CELERY_BROKER_URL = "redis://127.0.0.1:6379/0"
$env:DISABLE_EMAIL = "true"
$env:DISABLE_PASSWORD_CHECK = "true"
$env:FLASK_APP = "app:app"
& .\.venv\Scripts\python.exe -m flask test app.tests.test_intelligent_reminders
```

The full upstream suite is run with the same variables and `flask test`.
`scripts/test-intelligent-reminders.ps1` is the Windows wrapper.

## Activation rules

1. Apply the migration in a non-production environment.
2. Keep `intelligent_notifications_enabled` false until legal, product,
   accessibility, and device testing is complete.
3. Configure Web Push VAPID keys only in the deployment secret store; never
   commit them.
4. Enable for one synthetic company first and inspect the audit events.
5. Confirm that the employee still validates the original activity flow.

Run one Celery beat process (`clock` in the Procfile) and at least one Celery
worker. Beat schedules start reminders and periodically dispatches events that
are due in PostgreSQL. An alert remains visible to its intended active
company manager if the recipient has no reachable Web Push subscription.
The integration test uses synthetic accounts in two companies and a mocked
push transport.

## Current status and boundaries

The deterministic engine, storage model, audit trail, settings UI, frontend
build and lint, and targeted backend tests are implemented. The complete
transition adapter from every live activity/employment/absence event to the
new planner is intentionally not claimed as complete. Offline conflict
resolution, native lock-screen mutation execution, real Android/iOS push
testing, and production deployment require a separate approved integration
phase.

No production data, government service, cloud database, cloud deployment, or
external GitHub push is used by the local validation procedure.
