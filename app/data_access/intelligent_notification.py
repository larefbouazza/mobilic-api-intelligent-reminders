import graphene
from graphene.types.generic import GenericScalar

from app.helpers.graphene_types import BaseSQLAlchemyObjectType, TimeStamp
from app.models.intelligent_notification import IntelligentNotificationEvent


class IntelligentNotificationEventOutput(BaseSQLAlchemyObjectType):
    class Meta:
        model = IntelligentNotificationEvent
        only_fields = (
            "id",
            "company_id",
            "user_id",
            "kind",
            "status",
            "idempotency_key",
            "scheduled_for",
            "sent_at",
            "responded_at",
            "payload",
            "failure_reason",
        )

    scheduled_for = TimeStamp()
    sent_at = TimeStamp()
    responded_at = TimeStamp()
    payload = GenericScalar()
