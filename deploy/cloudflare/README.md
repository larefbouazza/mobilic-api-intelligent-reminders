# Tokrize Cloudflare pilot — deployed 2026-12-01

Live URL: https://tokrize.com/temps-pro/
Worker: `tokrize-edge-pilot`; database: `tokrize-edge-pilot`.
Deployed source/test revision: `27610081b46db68dfe9952b2903534211cfec58d`.
The original root site, original `/api/*` routes, existing D1 databases, accounts and payment service remain separate.

## Releases and verification

- Apply `schema.sql`, then additive migrations `002-demo-history.sql` and `003-demo-push.sql` exactly once to the pilot database only.
- Node syntax, mocked D1 state-transition tests, CSV isolation, endpoint allowlist, VAPID signature, scoped browser script syntax, cancellation and once-only scheduled push tests passed in GitHub Actions.
- Live HTTPS page, health check, public push configuration and scoped notification service worker were verified externally. Existing `/api/health` responds as before.
- The deployed worker has independently generated VAPID keys in Cloudflare secret bindings; do not rotate or expose the private key in source or logs. Preserve the secret bindings when updating the worker.
- Cron: `*/5 * * * *` UTC, at most three due push attempts per invocation. Each synthetic session may opt in to one test; endpoint removed upon claim/cancellation or expiry. Provider acceptance is not proof of phone delivery.
- No real push delivery, phone/browser permission matrix, load test, real employee account or official Mobilic submission was verified. The UI explicitly says simulation.

## Go-live gates for real companies

This is not a replacement for the full Mobilic application. Real company/employee identity and roles, invitation and revocation, audit/retention, authorization isolation, validated regulatory calculations, incident response, and an independent privacy/security review must be completed before collecting real employee records. The existing Tokrize account API is a different product (application tester requests), not an employment directory. Do not treat its admin status as an employment role.

Official Mobilic sync requires operator registration/authorization and actual sandbox credentials. Do not automatically send simulated or real employee data to official Mobilic until the consent/mandate, official ID mapping, outbox, reconciliation and sandbox acceptance workflow in ../MOBILIC-INTEGRATION.md is validated.

Free Cloudflare limits are shared at account level. This pilot uses no Containers or paid plan activation. A maximum of 100 simultaneous synthetic sessions and 12 transitions per session is intentionally enforced. Push delivery may be delayed or fail; test on actual devices before expanding use.
