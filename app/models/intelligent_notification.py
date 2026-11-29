from app import db
from app.helpers.db import DateTimeStoredAsUTC
from app.models.base import BaseModel
from sqlalchemy.dialects.postgresql import JSONB


def _default_intelligent_notification_config():
    return {
        "timezone": "Europe/Paris",
        "start_time": "07:00",
        "end_time": "17:00",
        "break_reminder_time": "12:00",
        "break_duration_minutes": 60,
        "reminder_intervals_minutes": [5, 10],
        "manager_escalation_delay_minutes": 30,
        "work_days": [0, 1, 2, 3, 4],
    }


class IntelligentNotificationSettings(BaseModel):
    """Company-scoped opt-in configuration for the experimental feature.

    Regulatory thresholds deliberately do not live here. They must be read
    from Mobilic's existing regulation engine at evaluation time.
    """

    __tablename__ = "intelligent_notification_settings"

    company_id = db.Column(
        db.Integer,
        db.ForeignKey("company.id"),
        nullable=False,
        unique=True,
        index=True,
    )
    company = db.relationship("Company", backref="intelligent_notification_settings")
    enabled = db.Column(db.Boolean, nullable=False, default=False)
    config = db.Column(
        JSONB(none_as_null=True),
        nullable=False,
        default=_default_intelligent_notification_config,
    )
    updated_by_id = db.Column(
        db.Integer, db.ForeignKey("user.id"), nullable=True
    )


class IntelligentNotificationEvent(BaseModel):
    """Idempotent scheduling and delivery audit record.

    An event is not an activity and cannot change official working-time data.
    """

    __tablename__ = "intelligent_notification_event"

    company_id = db.Column(
        db.Integer, db.ForeignKey("company.id"), nullable=False, index=True
    )
    user_id = db.Column(
        db.Integer, db.ForeignKey("user.id"), nullable=False, index=True
    )
    kind = db.Column(db.String(64), nullable=False)
    status = db.Column(db.String(32), nullable=False, default="scheduled")
    idempotency_key = db.Column(db.String(255), nullable=False, unique=True)
    scheduled_for = db.Column(DateTimeStoredAsUTC, nullable=False)
    sent_at = db.Column(DateTimeStoredAsUTC, nullable=True)
    responded_at = db.Column(DateTimeStoredAsUTC, nullable=True)
    payload = db.Column(JSONB(none_as_null=True), nullable=False, default=dict)
    failure_reason = db.Column(db.Text, nullable=True)
