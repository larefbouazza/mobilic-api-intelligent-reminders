import unittest
from scripts.check_production import problems


class TestProductionCheck(unittest.TestCase):
    def example(self):
        values = {key: "test-only-value" for key in (
            "DATABASE_URL", "CELERY_BROKER_URL", "TOTP_ENCRYPTION_KEY", "MAILJET_API_KEY",
            "MAILJET_API_SECRET", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY", "VAPID_CLAIM_EMAIL")}
        values.update({key: "synthetic-test-value-with-at-least-32-characters" for key in (
            "JWT_SECRET_KEY", "HASH_ID_SECRET", "HMAC_SIGNING_KEY", "CONTROL_SIGNING_KEY")})
        values.update(MOBILIC_ENV="prod", FRONTEND_URL="https://tokrize.example",
            MAIL_SENDER_ADDRESS="sender@tokrize.example", MAIL_CONTACT_ADDRESS="support@tokrize.example",
            DISABLE_EMAIL="false", DISABLE_PASSWORD_CHECK="false", FLASK_DEBUG="false")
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
