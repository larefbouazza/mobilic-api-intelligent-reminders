# Local demonstration checklist

This is a synthetic demonstration only. It must not use a real employee,
company, production database, or production push key.

1. Start PostgreSQL on port `55432` and Redis on port `6379`.
2. Run the migration and the targeted test wrapper.
3. Start the API with `MOBILIC_ENV=dev` and the local database URL.
4. Start the frontend with `REACT_APP_API_HOST=http://localhost:5000`.
5. In the manager settings, open **Alertes préventives** and verify that the
   switch is off.
6. Enable the feature for the synthetic company only, save, and inspect the
   audit list.
7. Trigger a normal Mobilic activity in the demo account. A reminder may open
   the original activity flow, but it must never create, end, or alter an
   activity without an explicit user action.

The demo is complete only when the original activity, authentication, and
control flows still work and the audit event contains an idempotency key.
