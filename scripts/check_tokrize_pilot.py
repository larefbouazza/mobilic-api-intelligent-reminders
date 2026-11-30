"""Exercise real cookies, recorded work and escalation via the local HTTP API."""

import json
import os
from datetime import datetime, time, timedelta, timezone
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener
from zoneinfo import ZoneInfo
from uuid import uuid4

from sqlalchemy.engine.url import make_url

from app import app, db
from app.models import Company, User
from app.domain.gender import Gender
from app.seed import UserFactory
from app.models.user_agreement import UserAgreement, UserAgreementStatus
from app.models.push_subscription import PushSubscription
from app.services.intelligent_notifications import (
    deliver_due_intelligent_reminders,
    schedule_service_start_reminder,
)
from config import MOBILIC_ENV


GATEWAY = "http://127.0.0.1:4173"
LOGIN = """
mutation Login($email: Email!, $password: String!) {
  auth { login(email: $email, password: $password) { totpRequired } }
}
"""
ALERTS = """
query Alerts($id: Int!, $companyIds: [Int]) {
  user(id: $id) { adminedCompanies(companyIds: $companyIds) {
    preventiveAlerts { kind status payload }
  } }
}
"""


class PilotSession:
    def __init__(self, alias):
        self.http = build_opener(HTTPCookieProcessor(CookieJar()))
        self.call(LOGIN, {"email": f"{alias}@tokrize.test",
                         "password": os.environ["TOKRIZE_PILOT_PASSWORD"]})
        authenticated = self.call("{ checkAuth { success userId } }")["checkAuth"]
        assert authenticated["success"], f"Real cookie login failed for {alias}"
        self.id = authenticated["userId"]

    def call(self, query, variables=None):
        body = json.dumps({"query": query, "variables": variables or {}}).encode()
        req = Request(GATEWAY + "/api/graphql", data=body, headers={
            "Content-Type": "application/json", "Origin": GATEWAY,
        })
        try:
            with self.http.open(req, timeout=15) as response:
                output = json.load(response)
        except HTTPError as error:
            output = json.load(error)
            if not output.get("errors"):
                raise
        if output.get("errors"):
            raise ValueError([item.get("message") for item in output["errors"]])
        return output["data"]

    def companies_with_alerts(self, company_id):
        return self.call(ALERTS, {"id": self.id, "companyIds": [company_id]})[
            "user"
        ]["adminedCompanies"]


def smoke():
    url = make_url(app.config["SQLALCHEMY_DATABASE_URI"])
    if (MOBILIC_ENV != "dev" or url.host != "127.0.0.1"
            or url.database != "tokrize-pilot" or app.config["DISABLE_PASSWORD_CHECK"]
            or not app.config["DISABLE_EMAIL"]):
        raise RuntimeError("The smoke test requires the dedicated local pilot")

    with app.app_context():
        assert PushSubscription.query.first() is None, "Pilot must not send device notifications"
        company = Company.query.filter_by(usual_name="Tokrize Pilote A").one()
        late = User.query.filter_by(email="late@tokrize.test").one()
        company_id, late_id = company.id, late.id
        actual_time = datetime.now(timezone.utc)
        paris = ZoneInfo("Europe/Paris")
        work_date = actual_time.astimezone(paris).date() - timedelta(days=1)
        # An open historical activity would overlap earlier pilot missions.
        # Isolate each run instead of relaxing the application's overlap checks.
        worker_alias = "worker-" + uuid4().hex
        pilot_worker = UserFactory.create(
            email=f"{worker_alias}@tokrize.test",
            password=os.environ["TOKRIZE_PILOT_PASSWORD"],
            first_name="Camille", last_name="Pilote",
            gender=next(iter(Gender)), post__company=company,
            post__has_admin_rights=False,
        )
        UserAgreement.get_or_create(pilot_worker.id, initial_status=UserAgreementStatus.ACCEPTED)
        shift = datetime.combine(work_date, time(8), tzinfo=paris)
        missed_start = (actual_time - timedelta(minutes=3)).replace(second=0, microsecond=0)
        schedule_service_start_reminder(company_id, late_id, missed_start, 1)
        db.session.commit()

    manager = PilotSession("manager")
    worker = PilotSession(worker_alias)
    outsider = PilotSession("other-manager")
    print("Real cookie sessions authenticated for manager, worker and outsider.")

    mission = worker.call("""
      mutation Create($company: Int!, $name: String!) {
        activities { createMission(companyId: $company, name: $name) { id } }
      }
    """, {"company": company_id, "name": "Pilot " + actual_time.isoformat(timespec="seconds")})
    mission_id = mission["activities"]["createMission"]["id"]
    activity = worker.call("""
      mutation Record($mission: Int!, $start: TimeStamp!, $type: ActivityTypeEnum!) {
        activities { logActivity(missionId: $mission, type: $type, startTime: $start, switch: true) {
          id userId endTime
        } }
      }
    """, {"mission": mission_id, "start": int(shift.timestamp()),
          "type": "work"})["activities"]["logActivity"]
    assert activity["userId"] == worker.id and activity["endTime"] is None
    with app.app_context():
        deliver_due_intelligent_reminders()

    before = manager.companies_with_alerts(company_id)[0]["preventiveAlerts"]
    named = {(alert["kind"], alert["payload"]["worker_name"],
              alert["payload"].get("worker_user_id")) for alert in before}
    for expected in {
        ("manager_service_start_escalation", "Alex Pilote", late_id),
        ("manager_break_escalation", "Camille Pilote", worker.id),
        ("manager_service_end_escalation", "Camille Pilote", worker.id),
    }:
        assert expected in named, f"Missing {expected[0]}"
    assert not worker.companies_with_alerts(company_id)
    assert not outsider.companies_with_alerts(company_id)
    print("Named start, break and end alerts visible only to the authorized manager.")

    break_time = int((shift + timedelta(hours=7)).timestamp())
    updated = worker.call("""
      mutation Break($activity: Int!, $stop: TimeStamp!) {
        activities { editActivity(activityId: $activity, endTime: $stop) { endTime } }
      }
    """, {"activity": activity["id"], "stop": break_time})
    assert updated["activities"]["editActivity"]["endTime"] == break_time
    ended = worker.call("""
      mutation End($mission: Int!, $stop: TimeStamp!) {
        activities { endMission(missionId: $mission, endTime: $stop) { id } }
      }
    """, {"mission": mission_id, "stop": break_time + 30 * 60})
    assert ended["activities"]["endMission"]["id"] == mission_id
    print("Worker recorded a break and finalized the mission through the same HTTP API.")


if __name__ == "__main__":
    smoke()
