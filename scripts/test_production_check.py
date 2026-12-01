import unittest
import base64
from scripts.check_production import problems


class TestProductionCheck(unittest.TestCase):
    def example(self):
        values = {key: "test-only-value" for key in (
            "DATABASE_URL", "CELERY_BROKER_URL", "TOTP_ENCRYPTION_KEY", "MAILJET_API_KEY",
            "MAILJET_API_SECRET", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY", "VAPID_CLAIM_EMAIL")}
        values.update({key: key + "-synthetic-test-value-with-at-least-32-characters" for key in (
            "JWT_SECRET_KEY", "HASH_ID_SECRET", "HMAC_SIGNING_KEY", "CONTROL_SIGNING_KEY")})
        values.update(MOBILIC_ENV="prod", FRONTEND_URL="https://tokrize.example",
            MAIL_SENDER_ADDRESS="sender@tokrize.example", MAIL_CONTACT_ADDRESS="support@tokrize.example",
            DISABLE_EMAIL="false", DISABLE_PASSWORD_CHECK="false", FLASK_DEBUG="false")
        values.update(DATABASE_URL="postgresql://test:test@db/test", CELERY_BROKER_URL="redis://redis:6379/0",
                      TOTP_ENCRYPTION_KEY=base64.urlsafe_b64encode(b"0" * 32).decode())
        return values

    def test_missing_settings_block(self):
        self.assertTrue(problems({}))

    def test_present_settings_pass_presence_check_only(self):
        self.assertEqual(problems(self.example()), [])

    def test_password_bypass_blocks(self):
        values = self.example()
        values["DISABLE_PASSWORD_CHECK"] = "true"
        self.assertTrue(any("DISABLE_PASSWORD_CHECK" in p for p in problems(values)))

    def test_secret_values_never_printed_in_errors(self):
        values = self.example()
        values["JWT_SECRET_KEY"] = "sensitive"
        self.assertNotIn("sensitive", str(problems(values)))

    def test_government_sender_blocks(self):
        values = self.example()
        values["MAIL_SENDER_ADDRESS"] = "sender@service.gouv.fr"
        self.assertTrue(any("MAIL_SENDER_ADDRESS" in p for p in problems(values)))

    def test_non_origin_frontend_rejected(self):
        for origin in ("https://example.com/path", "https://example.com?x=1", "https://example.com#fragment", "https://[broken", "https://example.com:bad"):
            values = self.example()
            values["FRONTEND_URL"] = origin
            self.assertTrue(any("FRONTEND_URL" in p for p in problems(values)))

    def test_invalid_key_rejected(self):
        values = self.example()
        values["TOTP_ENCRYPTION_KEY"] = "not-a-fernet-key"
        self.assertTrue(any("TOTP_ENCRYPTION_KEY" in p for p in problems(values)))

    def test_reused_secrets_rejected(self):
        values = self.example()
        values["HASH_ID_SECRET"] = values["JWT_SECRET_KEY"]
        self.assertTrue(any("independent" in p for p in problems(values)))

    def test_invalid_connection_urls_rejected(self):
        for key in ("DATABASE_URL", "CELERY_BROKER_URL"):
            values = self.example()
            values[key] = "placeholder"
            self.assertTrue(any(key in p for p in problems(values)))
