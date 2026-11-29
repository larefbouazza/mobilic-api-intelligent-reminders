# Security and privacy

- Feature state is company-scoped and false by default.
- Company settings and preventive-alert reads use existing company-admin
  authorization.
- Event rows contain IDs and scheduling metadata, not message content from
  private conversations or location history.
- Idempotency prevents duplicate delivery records on retries.
- VAPID private keys, JWTs, database URLs, and push subscriptions are runtime
  secrets and must never be committed.
- Push actions are deep links, not privileged mutations. The user must still
  authenticate and confirm the original Mobilic action.
- Tests use synthetic data and loopback PostgreSQL/Redis only.
- No production, government, cloud, or real employee data was accessed.

Before any production review, the owner must complete a DPIA/legal review,
accessibility review, browser/device push testing, retention review, and
secret-scanning review of the final fork.
