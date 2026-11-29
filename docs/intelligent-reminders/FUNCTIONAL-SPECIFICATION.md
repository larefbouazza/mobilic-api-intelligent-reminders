# Functional specification

## Objective

Help a worker and the company manager notice a likely forgotten break or
service end, while preserving Mobilic's existing legal computation and user
confirmation flows.

## Behaviour

- The company flag is off by default.
- A work activity can start an opt-in reminder plan.
- The plan uses the real uninterrupted-work start and the active Mobilic
  regulation data to derive the legal deadline.
- Worker reminders are informational and safety-oriented.
- Worker break reminders expose three pressable actions: start the break,
  remind later, or confirm that the break was already taken. Each action has a
  title, a same-colour icon asset, and a safe Mobilic deep link.
- The default start-of-service time is 07:00 Europe/Paris and is editable by
  the company administrator. When the PWA is open, the start reminder is a
  full-screen confirmation gate with a "not working today" option; it never
  creates a mission without the worker's normal Mobilic flow.
- A manager escalation is an auditable event, not a sanction or an automatic
  correction.
- Manager escalations are delivered to the company's active administrators and
  include the worker's display name and the missing step (service start, break,
  or service end). A "Voir le salarié" action opens the manager area.
- A service-end reminder opens the original end-service flow.
- A valid new work session cancels stale scheduled events for the prior session.
- Repeated requests use an idempotency key and do not duplicate events.

## Explicit non-goals

The feature never creates, edits, closes, validates, or deletes a Mobilic
activity. It never lets a company manager set a legal threshold. It does not
execute a GraphQL mutation from a lock-screen notification.

## Acceptance criteria

1. Disabled companies produce no intelligent reminder events.
2. The six-hour synthetic scenario produces reminders at the configured first
   point, legal-deadline minus 30 minutes, legal-deadline minus 20 minutes,
   manager escalation, and the legal deadline.
3. A different regulation deadline is followed without hardcoded six-hour
   logic.
4. A valid break or a new work session makes the old plan ineligible.
5. The original activity and control tests remain the source of truth.
