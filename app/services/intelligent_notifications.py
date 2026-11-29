"""Opt-in delivery adapter for the intelligent reminder prototype."""

from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app import app, db
from app.domain.intelligent_reminders import (
    build_break_reminder_plan,
    build_service_start_reminder_plan,
    build_service_reminder_plan,
    normalize_config,
)
from app.domain.push_notification import send_push_notification
from app.helpers.celery import celery
from app.models.company import Company
from app.models.employment import Employment
from app.models.intelligent_notification import (
    IntelligentNotificationEvent,
    IntelligentNotificationSettings,
)
from app.models.regulation_check import RegulationCheck, RegulationCheckType
from app.domain.regulations_helper import resolve_variables
from app.domain.regulations import get_default_business
from sqlalchemy import desc


def get_intelligent_settings(company_id):
    # This function is called from inside activity transactions. Reading the
    # opt-in flag must not flush a newly-created Activity before the caller's
    # existing transaction reaches its normal flush/commit point.
    with db.session.no_autoflush:
        settings = IntelligentNotificationSettings.query.filter_by(
            company_id=company_id
        ).one_or_none()
    if settings is None:
        return False, normalize_config(None)
    return settings.enabled, normalize_config(settings.config)


def schedule_break_reminders(
    company_id,
    user_id,
    work_start,
    first_reminder_at,
    legal_deadline,
    has_valid_break=False,
):
    """Persist and enqueue a plan; never creates or edits a Mobilic activity."""

    enabled, _ = get_intelligent_settings(company_id)
    if not enabled:
        return []

    decisions = build_break_reminder_plan(
        user_id=user_id,
        work_start=work_start,
        first_reminder_at=first_reminder_at,
        legal_deadline=legal_deadline,
        has_valid_break=has_valid_break,
    )
    _cancel_stale_plans(company_id, user_id, work_start)
    _persist_decisions(company_id, user_id, decisions)
    return decisions


def schedule_service_start_reminder(company_id, user_id, scheduled_start):
    """Persist a start-of-day reminder; it never starts a mission itself."""

    enabled, _ = get_intelligent_settings(company_id)
    if not enabled:
        return []
    decisions = build_service_start_reminder_plan(user_id, scheduled_start)
    _persist_decisions(company_id, user_id, decisions)
    return decisions


def schedule_intelligent_reminders_for_activity(activity, reception_time=None):
    """Bridge an actual Mobilic work activity to the opt-in planner.

    The regulation deadline is read from Mobilic's current regulation data;
    if it cannot be resolved, this experimental path does nothing and the
    existing production break-alert path remains untouched.
    """

    if activity.end_time:
        return []

    from app.jobs.break_alert import (
        WORK_ACTIVITY_TYPES,
        get_uninterrupted_work_start,
    )

    if activity.type not in WORK_ACTIVITY_TYPES:
        return []

    company_id = activity.mission.company_id
    enabled, config = get_intelligent_settings(company_id)
    if not enabled:
        return []

    work_start = get_uninterrupted_work_start(
        activity.user, activity.mission, activity.start_time
    )
    legal_deadline = _legal_deadline_for_activity(activity, work_start)
    if legal_deadline is None:
        return []

    first_reminder_at = _configured_break_time(
        work_start, config["break_reminder_time"], config["timezone"]
    )
    decisions = schedule_break_reminders(
        company_id=company_id,
        user_id=activity.user_id,
        work_start=work_start,
        first_reminder_at=first_reminder_at,
        legal_deadline=legal_deadline,
    )

    expected_end = _configured_service_end(
        work_start, config["end_time"], config["timezone"]
    )
    end_decisions = build_service_reminder_plan(
        user_id=activity.user_id,
        work_start=work_start,
        expected_end=expected_end,
        reminder_intervals_minutes=config["reminder_intervals_minutes"],
    )
    _persist_decisions(company_id, activity.user_id, end_decisions)
    return decisions + end_decisions


def _persist_decisions(company_id, user_id, decisions):
    for decision in decisions:
        event = IntelligentNotificationEvent.query.filter_by(
            idempotency_key=decision.idempotency_key
        ).one_or_none()
        if event is not None:
            continue
        event = IntelligentNotificationEvent(
            company_id=company_id,
            user_id=user_id,
            kind=decision.kind,
            status="scheduled",
            idempotency_key=decision.idempotency_key,
            scheduled_for=decision.due_at,
            payload=decision.payload,
        )
        db.session.add(event)
        db.session.flush()
        due_at = decision.due_at
        now = datetime.now(tz=due_at.tzinfo) if due_at.tzinfo else datetime.now()
        eta = max(due_at, now + timedelta(seconds=2))
        send_intelligent_notification_task.apply_async(args=[event.id], eta=eta)


def _cancel_stale_plans(company_id, user_id, work_start):
    for event in IntelligentNotificationEvent.query.filter_by(
        company_id=company_id, user_id=user_id, status="scheduled"
    ).all():
        previous_work_start = (event.payload or {}).get("work_start")
        if previous_work_start and previous_work_start != work_start.isoformat():
            event.status = "cancelled"


def _legal_deadline_for_activity(activity, work_start):
    employment = (
        Employment.query.filter_by(
            user_id=activity.user_id, company_id=activity.mission.company_id
        )
        .order_by(desc(Employment.creation_time))
        .first()
    )
    company = Company.query.get(activity.mission.company_id)
    business = (
        employment.business
        if employment and employment.business
        else company.business
    )
    if business is None:
        business = get_default_business()
    if business is None:
        return None
    check = (
        RegulationCheck.query.filter(
            RegulationCheck.type == RegulationCheckType.ENOUGH_BREAK
        )
        .order_by(desc(RegulationCheck.date_application_start))
        .first()
    )
    if check is None:
        check = (
            RegulationCheck.query.filter(
                RegulationCheck.type
                == RegulationCheckType.MAXIMUM_UNINTERRUPTED_WORK_TIME
            )
            .order_by(desc(RegulationCheck.date_application_start))
            .first()
        )
    if check is None:
        return None
    variables = resolve_variables(check.variables, business)
    hours = variables.get("MAXIMUM_DURATION_OF_UNINTERRUPTED_WORK_IN_HOURS")
    if hours is None:
        return None
    return work_start + timedelta(hours=float(hours))


def _configured_break_time(work_start, configured_time, timezone_name):
    return _configured_local_time(work_start, configured_time, timezone_name, 5)


def _configured_service_end(work_start, configured_time, timezone_name):
    return _configured_local_time(work_start, configured_time, timezone_name, 9)


def _configured_local_time(work_start, configured_time, timezone_name, fallback_hours):
    tz = ZoneInfo(timezone_name)
    aware_start = (
        work_start.replace(tzinfo=timezone.utc)
        if work_start.tzinfo is None
        else work_start
    )
    local_start = aware_start.astimezone(tz)
    hour, minute = (int(part) for part in configured_time.split(":", 1))
    candidate = datetime.combine(
        local_start.date(), time(hour=hour, minute=minute), tzinfo=tz
    )
    if candidate <= local_start:
        candidate = aware_start + timedelta(hours=fallback_hours)
    if work_start.tzinfo is None:
        return candidate.astimezone(timezone.utc).replace(tzinfo=None)
    return candidate


@celery.task()
def send_intelligent_notification_task(event_id):
    """Send only a proposal; a click must use the original Mobilic flow."""

    with app.app_context():
        event = IntelligentNotificationEvent.query.get(event_id)
        if event is None or event.status != "scheduled":
            return False

        enabled, _ = get_intelligent_settings(event.company_id)
        if not enabled:
            event.status = "cancelled"
            db.session.commit()
            return False

        actions = _actions_for_kind(event.kind)
        sent = send_push_notification(
            user_id=event.user_id,
            title=_title_for_kind(event.kind),
            body=_body_for_kind(event.kind),
            data={
                "intelligentReminderEventId": event.id,
                "url": "/app?intelligentReminder=" + str(event.id),
                "actions": actions,
                **(event.payload or {}),
            },
        )
        event.status = "sent" if sent else "delivery_unavailable"
        event.sent_at = datetime.now() if sent else None
        if not sent:
            event.failure_reason = "No configured or reachable Push subscription"
        db.session.commit()
        return sent


def mark_intelligent_notification_responded(event_id):
    """Audit acknowledgement; it never writes an activity."""

    event = IntelligentNotificationEvent.query.get(event_id)
    if event is None:
        return False
    event.status = "responded"
    event.responded_at = datetime.now()
    db.session.commit()
    return True


def _title_for_kind(kind):
    return {
        "service_start": "Rappel de début de service",
        "break_first": "Rappel de pause",
        "break_second": "Pause à enregistrer",
        "break_final": "Dernier rappel de pause",
        "manager_break_escalation": "Alerte préventive : pause non enregistrée",
        "break_legal_deadline": "Alerte réglementaire à vérifier",
    }.get(kind, "Rappel Mobilic")


def _body_for_kind(kind):
    return {
        "service_start": "Il est temps de commencer votre service.",
        "break_first": "Il est temps de prendre votre pause.",
        "break_second": "Votre temps de travail continu approche du seuil applicable.",
        "break_final": "Dernier rappel : vérifiez votre pause dès que vous pouvez vous arrêter en sécurité.",
        "manager_break_escalation": "Un salarié n’a pas enregistré de pause ; vérifiez la situation dans Mobilic.",
        "break_legal_deadline": "Le seuil réglementaire est atteint : vérifiez la situation réelle dans Mobilic.",
    }.get(kind, "Vérifiez votre situation dans Mobilic.")


def _actions_for_kind(kind):
    if kind == "service_start":
        return [
            {
                "action": "start-mission",
                "title": "Commencer une mission",
                "icon": "/notifications/service-start.svg",
                "url": "/app?intelligentReminder=service-start&action=mission",
            },
            {
                "action": "start-tour",
                "title": "Démarrer une tournée",
                "icon": "/notifications/service-tour.svg",
                "url": "/app?intelligentReminder=service-start&action=tour",
            },
            {
                "action": "not-working",
                "title": "Je ne travaille pas aujourd’hui",
                "icon": "/notifications/service-off.svg",
                "url": "/app?intelligentReminder=service-start&action=off",
            },
        ]
    if kind in {
        "break_first",
        "break_second",
        "break_final",
        "break_legal_deadline",
    }:
        return [
            {
                "action": "start-break",
                "title": "Commencer ma pause",
                "icon": "/notifications/pause-start.svg",
                "url": "/app?intelligentReminder=break&action=start",
            },
            {
                "action": "remind-break",
                "title": "Me rappeler plus tard",
                "icon": "/notifications/pause-later.svg",
                "url": "/app?intelligentReminder=break&action=remind",
            },
            {
                "action": "already-break",
                "title": "J’ai déjà pris ma pause",
                "icon": "/notifications/pause-done.svg",
                "url": "/app?intelligentReminder=break&action=already",
            },
        ]
    if kind == "service_end":
        return [
            {
                "action": "end-service",
                "title": "Terminer mon service",
                "icon": "/notifications/service-end.svg",
                "url": "/app?intelligentReminder=service-end&action=end",
            },
            {
                "action": "continue-service",
                "title": "Je travaille encore",
                "icon": "/notifications/service-continue.svg",
                "url": "/app?intelligentReminder=service-end&action=continue",
            },
            {
                "action": "remind-service",
                "title": "Me rappeler dans 10 min",
                "icon": "/notifications/service-later.svg",
                "url": "/app?intelligentReminder=service-end&action=remind",
            },
        ]
    return []
