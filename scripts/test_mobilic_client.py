import json
from http.client import IncompleteRead, RemoteDisconnected
import unittest
from unittest.mock import Mock
from urllib.error import HTTPError, URLError
from integrations.mobilic.client import MobilicClient, MobilicError, NoRedirect, MAX_RESPONSE_BYTES


class Response:
    status = 200
    def __init__(self, value):
        self.value = value
    def read(self, size):
        return self.value[:size]
    def __enter__(self):
        return self
    def __exit__(self, *args):
        pass


class TestMobilicClient(unittest.TestCase):
    def client(self, value=None, **options):
        opener = Mock()
        opener.open.return_value = Response(json.dumps(value or {"data": {"me": {"id": 5}}}).encode())
        return MobilicClient("42", "secret-token", opener=opener, **options), opener

    def test_defaults_to_official_sandbox(self):
        client, opener = self.client()
        self.assertEqual(client.me(), {"id": 5})
        req = opener.open.call_args.args[0]
        self.assertEqual(req.full_url, "https://api.sandbox.mobilic.beta.gouv.fr/graphql")
        self.assertEqual(req.get_header("X-employment-token"), "secret-token")
        self.assertEqual(req.get_header("X-client-id"), "42")
        self.assertNotIn("secret-token", req.data.decode())
        self.assertEqual(opener.open.call_args.kwargs["timeout"], 15)

    def test_user_token_header(self):
        client, opener = self.client(token_type="user")
        client.me()
        req = opener.open.call_args.args[0]
        self.assertEqual(req.get_header("Authorization"), "Bearer secret-token")
        self.assertIsNone(req.get_header("X-employment-token"))

    def test_production_is_explicit(self):
        with self.assertRaises(ValueError):
            self.client(environment="production")
        client, _ = self.client(environment="production", production_authorized=True)
        self.assertEqual(client.endpoint, "https://api.mobilic.beta.gouv.fr/graphql")

    def test_invalid_credentials_and_endpoint_rejected(self):
        for options in ({"environment": "https://attacker.example"}, {"token_type": "password"}, {"timeout": 0}):
            with self.assertRaises(ValueError):
                self.client(**options)
        for token in (None, "", "x\r\nAuthorization: x"):
            with self.assertRaises(ValueError):
                MobilicClient("42", token)

    def test_partial_graphql_error_not_marked_success(self):
        client, _ = self.client({"data": {"me": {}}, "errors": [{"message": "secret-token"}]})
        with self.assertRaises(MobilicError) as raised:
            client.me()
        self.assertEqual(str(raised.exception), "graphql_error")
        self.assertNotIn("secret-token", str(raised.exception))

    def test_mutation_timeout_is_uncertain_and_never_retried(self):
        client, opener = self.client()
        opener.open.side_effect = URLError("secret-token")
        with self.assertRaises(MobilicError) as raised:
            client.create_mission(10, "Test")
        self.assertTrue(raised.exception.uncertain)
        self.assertEqual(opener.open.call_count, 1)
        self.assertNotIn("secret-token", str(raised.exception))

    def test_revoked_access_and_rate_limits(self):
        for status, expected in ((401, "access_denied"), (403, "access_denied"), (429, "rate_limited")):
            client, opener = self.client()
            opener.open.side_effect = HTTPError(client.endpoint, status, "private", {}, None)
            with self.assertRaises(MobilicError) as raised:
                client.me()
            self.assertEqual(raised.exception.code, expected)
            self.assertEqual(opener.open.call_count, 1)

    def test_invalid_and_oversized_response(self):
        for raw, expected in ((b"not json", "invalid_json"), (b"x" * (MAX_RESPONSE_BYTES + 1), "response_too_large")):
            client, opener = self.client()
            opener.open.return_value = Response(raw)
            with self.assertRaises(MobilicError) as raised:
                client.me()
            self.assertEqual(raised.exception.code, expected)

    def test_no_credential_forwarding_on_redirect(self):
        self.assertIsNone(NoRedirect().redirect_request(None, None, 302, "", {}, "https://elsewhere.test"))

    def test_mutation_variables_are_not_interpolated(self):
        client, opener = self.client({"data": {"activities": {"createMission": {"id": 7}}}})
        name = 'special " { mutation }'
        self.assertEqual(client.create_mission(10, name), {"id": 7})
        body = json.loads(opener.open.call_args.args[0].data)
        self.assertNotIn(name, body["query"])
        self.assertEqual(body["variables"], {"companyId": 10, "name": name})

    def test_activity_uses_official_ids_and_switch_mode(self):
        client, opener = self.client({"data": {"activities": {"logActivity": {"id": 8}}}})
        client.log_activity(7, "work", 1700000000, user_id=5)
        body = json.loads(opener.open.call_args.args[0].data)
        self.assertIn("switch: true", body["query"])
        self.assertEqual(body["variables"]["missionId"], 7)
        self.assertEqual(body["variables"]["userId"], 5)

    def test_pause_ends_activity_and_resume_is_new_activity(self):
        client, opener = self.client({"data": {"activities": {"editActivity": {"id": 8}}}})
        client.edit_activity(8, end_time=1700000100)
        body = json.loads(opener.open.call_args.args[0].data)
        self.assertEqual(body["variables"]["endTime"], 1700000100)
        with self.assertRaises(ValueError):
            client.edit_activity(8, end_time=1, remove_end_time=True)

    def test_end_mission(self):
        client, opener = self.client({"data": {"activities": {"endMission": {"id": 7}}}})
        self.assertEqual(client.end_mission(7, 1700000200), {"id": 7})

    def test_null_mutation_result_requires_reconciliation(self):
        client, _ = self.client({"data": {"activities": {"createMission": None}}})
        with self.assertRaises(MobilicError) as raised:
            client.create_mission(10, "Test")
        self.assertTrue(raised.exception.uncertain)

    def test_invalid_activity_does_not_send(self):
        client, opener = self.client()
        with self.assertRaises(ValueError):
            client.log_activity(7, "PAUSE", 1700000000)
        opener.open.assert_not_called()

    def test_interrupted_mutation_response_requires_reconciliation(self):
        for error in (IncompleteRead(b"partial"), RemoteDisconnected("interrupted")):
            client, opener = self.client()
            opener.open.return_value.read = Mock(side_effect=error)
            with self.assertRaises(MobilicError) as raised:
                client.create_mission(10, "Test")
            self.assertEqual(raised.exception.code, "transport_error")
            self.assertTrue(raised.exception.uncertain)
            self.assertEqual(opener.open.call_count, 1)

    def test_rate_limited_mutation_never_assumes_no_write(self):
        client, opener = self.client()
        opener.open.side_effect = HTTPError(client.endpoint, 429, "private", {}, None)
        with self.assertRaises(MobilicError) as raised:
            client.end_mission(7, 1700000200)
        self.assertEqual(raised.exception.code, "rate_limited")
        self.assertTrue(raised.exception.uncertain)
        self.assertEqual(opener.open.call_count, 1)
