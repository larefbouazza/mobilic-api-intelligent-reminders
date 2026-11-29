"""Opt-in delivery adapter for the intelligent reminder prototype."""

from datetime import datetime, timedelta

from app import app, db
from app.domain.intelligent_reminders import (
    build_break_reminder_plan,
    normalize_config,
)
from app.domain.push_notification import send_push_notification
from app.helpers.celery import celery
from app.models.intelligent_notification import (
    IntelligentNotificationEvent,
    IntelligentNotificationSettings,
)


def get_intelligent_settings(company_id):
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

    enabled, config = get_intelligent_settings(company_id)
    if not enabled:
        return []

    decisions = build_break_reminder_plan(
        user_id=user_id,
        work_start=work_start,
        first_reminder_at=first_reminder_at,
        legal_deadline=legal_deadline,
        has_valid_break=has_valid_break,
    )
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
        eta = max(decision.due_at, datetime.now() + timedelta(seconds=2))
        send_intelligent_notification_task.apply_async(
            args=[event.id], eta=eta
        )
    return decisions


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

        action = _action_for_kind(event.kind)
        sent = send_push_notification(
            user_id=event.user_id,
            title=_title_for_kind(event.kind),
            body=_body_for_kind(event.kind),
            data={
                "intelligentReminderEventId": event.id,
                "url": "/app?intelligentReminder=" + str(event.id),
                "actions": [action] if action else [],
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
        "break_first": "Rappel de pause",
        "break_second": "Pause à enregistrer",
        "break_final": "Dernier rappel de pause",
        "manager_break_escalation": "Alerte préventive : pause non enregistrée",
        "break_legal_deadline": "Alerte réglementaire à vérifier",
    }.get(kind, "Rappel Mobilic")


def _body_for_kind(kind):
    return {
        "break_first": "Il est temps de prendre votre pause.",
        "break_second": "Votre temps de travail continu approche du seuil applicable.",
        "break_final": "Dernier rappel : vérifiez votre pause dès que vous pouvez vous arrêter en sécurité.",
        "manager_break_escalation": "Un salarié n’a pas enregistré de pause ; vérifiez la situation dans Mobilic.",
        "break_legal_deadline": "Le seuil réglementaire est atteint : vérifiez la situation réelle dans Mobilic.",
    }.get(kind, "Vérifiez votre situation dans Mobilic.")


def _action_for_kind(kind):
    if kind.startswith("break"):
        return {
            "action": "open-break-flow",
            "title": "Ouvrir Mobilic",
            "url": "/app?intelligentReminder=break",
        }
    return None
