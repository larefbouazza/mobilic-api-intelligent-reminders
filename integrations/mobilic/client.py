"""Server-only Mobilic transport. No credentials in the browser or logs.

This adapter does not wire the fork's local records into Mobilic. Callers must
supply official IDs, verify consent and persist acknowledgements. In particular,
a timeout after a mutation is ambiguous: NEVER blindly retry it.
"""
import json
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

ENDPOINTS = {
    "sandbox": "https://api.sandbox.mobilic.beta.gouv.fr/graphql",
    "production": "https://api.mobilic.beta.gouv.fr/graphql",
}
MAX_RESPONSE_BYTES = 2 * 1024 * 1024


class MobilicError(Exception):
    """Safe error category; intentionally excludes response bodies and tokens."""

    def __init__(self, code, uncertain=False):
        self.code = code
        self.uncertain = uncertain
        super().__init__(code)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class MobilicClient:
    def __init__(self, client_id, token, *, environment="sandbox",
                 token_type="employment", production_authorized=False,
                 timeout=15, opener=None):
        if environment not in ENDPOINTS:
            raise ValueError("Unknown Mobilic environment")
        if environment == "production" and production_authorized is not True:
            raise ValueError("Official production authorization must be configured")
        if token_type not in {"employment", "user"}:
            raise ValueError("Unknown token type")
        for value in (str(client_id), token):
            if not isinstance(value, str) or not value.strip() or any(c in value for c in "\r\n"):
                raise ValueError("Missing or invalid Mobilic credentials")
        if client_id is None or isinstance(client_id, bool):
            raise ValueError("Missing client ID")
        if not isinstance(timeout, (int, float)) or not 0 < timeout <= 60:
            raise ValueError("Timeout must be between 0 and 60 seconds")
        self.endpoint = ENDPOINTS[environment]
        self._headers = {"Content-Type": "application/json", "X-CLIENT-ID": str(client_id)}
        self._headers["X-EMPLOYMENT-TOKEN" if token_type == "employment" else "Authorization"] = (
            token if token_type == "employment" else "Bearer " + token
        )
        self.timeout = timeout
        self._opener = opener or build_opener(NoRedirect())

    def execute(self, query, variables=None):
        """One attempt only; even partial GraphQL responses are not success."""
        mutation = query.lstrip().startswith("mutation")
        body = json.dumps({"query": query, "variables": variables or {}}).encode()
        req = Request(self.endpoint, data=body, headers=self._headers, method="POST")
        try:
            with self._opener.open(req, timeout=self.timeout) as response:
                if response.status != 200:
                    raise MobilicError("unexpected_http_status", uncertain=mutation)
                raw = response.read(MAX_RESPONSE_BYTES + 1)
        except HTTPError as exc:
            if exc.code in (401, 403):
                raise MobilicError("access_denied") from None
            if exc.code == 429:
                raise MobilicError("rate_limited", uncertain=mutation) from None
            raise MobilicError("http_error", uncertain=mutation) from None
        except (URLError, OSError, HTTPException):
            raise MobilicError("transport_error", uncertain=mutation) from None
        if len(raw) > MAX_RESPONSE_BYTES:
            raise MobilicError("response_too_large", uncertain=mutation)
        try:
            result = json.loads(raw)
        except (ValueError, UnicodeError):
            raise MobilicError("invalid_json", uncertain=mutation) from None
        if not isinstance(result, dict) or result.get("errors") or not isinstance(result.get("data"), dict):
            raise MobilicError("graphql_error", uncertain=mutation)
        return result["data"]

    @staticmethod
    def _entity(data, *path, mutation=False):
        for key in path:
            if not isinstance(data, dict):
                raise MobilicError("invalid_operation_result", uncertain=mutation)
            data = data.get(key)
        if not isinstance(data, dict) or not data.get("id"):
            raise MobilicError("invalid_operation_result", uncertain=mutation)
        return data

    def me(self):
        return self._entity(self.execute("query { me { id } }"), "me")

    def create_mission(self, company_id, name):
        return self._entity(self.execute(
            "mutation($companyId: Int!, $name: String) { activities { "
            "createMission(companyId: $companyId, name: $name) { id name } } }",
            {"companyId": company_id, "name": name},
        ), "activities", "createMission", mutation=True)

    def log_activity(self, mission_id, activity_type, start_time, *, user_id=None, context=None):
        if activity_type not in {"work", "drive", "support", "transfer", "off"}:
            raise ValueError("Use a documented lowercase Mobilic activity type")
        return self._entity(self.execute(
            "mutation($missionId: Int!, $type: ActivityTypeEnum!, $startTime: TimeStamp!, "
            "$userId: Int, $context: GenericScalar) { activities { "
            "logActivity(missionId: $missionId, type: $type, startTime: $startTime, "
            "userId: $userId, context: $context, switch: true) { id type startTime } } }",
            {"missionId": mission_id, "type": activity_type, "startTime": start_time,
             "userId": user_id, "context": context},
        ), "activities", "logActivity", mutation=True)

    def edit_activity(self, activity_id, *, start_time=None, end_time=None, remove_end_time=False):
        if remove_end_time and end_time is not None:
            raise ValueError("Cannot supply and remove an end time")
        return self._entity(self.execute(
            "mutation($activityId: Int!, $startTime: TimeStamp, $endTime: TimeStamp, "
            "$removeEndTime: Boolean) { activities { editActivity(activityId: $activityId, "
            "startTime: $startTime, endTime: $endTime, removeEndTime: $removeEndTime) { id } } }",
            {"activityId": activity_id, "startTime": start_time,
             "endTime": end_time, "removeEndTime": remove_end_time},
        ), "activities", "editActivity", mutation=True)

    def end_mission(self, mission_id, end_time, *, user_id=None):
        return self._entity(self.execute(
            "mutation($missionId: Int!, $endTime: TimeStamp!, $userId: Int) { activities { "
            "endMission(missionId: $missionId, endTime: $endTime, userId: $userId) { id } } }",
            {"missionId": mission_id, "endTime": end_time, "userId": user_id},
        ), "activities", "endMission", mutation=True)
