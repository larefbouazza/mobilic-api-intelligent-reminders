# Technical architecture

```text
Mobilic activity transition
        |
        v
opt-in adapter -> existing regulation data -> pure planner
        |                                  |
        v                                  v
audit event + idempotency key          Celery ETA task
                                               |
                                               v
                                      existing Web Push service
                                               |
                                               v
                                  original Mobilic deep link only
```

The pure planner has no SQLAlchemy, Celery, or network dependency. The service
layer persists `IntelligentNotificationEvent` rows and delegates delivery to
Mobilic's existing push implementation. The migration is reversible. All
company-admin reads and writes are protected by the existing authorization
decorators.

The activity adapter is deliberately fail-closed: if no applicable regulation
check or business configuration can be resolved, it schedules nothing. The
legacy break alert remains unchanged and independent.
