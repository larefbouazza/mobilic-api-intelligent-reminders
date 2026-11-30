from pathlib import Path
from unittest import TestCase
from flask import render_template
from app import app
from app.helpers.mail import MailjetMessage, SENDER_ADDRESS, SENDER_NAME
from app.helpers.mail_type import EmailType


class TestTokrizeMail(TestCase):
    def test_sender_is_independent(self):
        self.assertEqual(SENDER_NAME, "Tokrize Temps Pro")
        self.assertNotIn("gouv.fr", SENDER_ADDRESS)
        message = MailjetMessage(EmailType.INVITATION, recipient="test@example.test", html="Test")
        self.assertIn("ReplyTo", message.payload)

    def test_activation_keeps_link_and_escapes_company(self):
        with app.app_context():
            html = render_template("account_activation_email.html", create_account=True,
                company_name="<script>unsafe</script>", activation_link="https://tokrize.test/activate?token=synthetic",
                has_admin_rights=True)
        self.assertIn("https://tokrize.test/activate?token=synthetic", html)
        self.assertNotIn("<script>", html.lower())
        self.assertIn("Tokrize", html)
        for forbidden in ("Mobilic", "gouv.fr", "gouvernementale", "MTES-MCT"):
            self.assertNotIn(forbidden, html)

    def test_invitation_no_official_branding(self):
        with app.app_context():
            html = render_template("invitation_email.html", company_name="Pilot",
                invitation_link="https://tokrize.test/invite?token=synthetic")
        for forbidden in ("Mobilic", "gouv.fr", "gouvernementale", "MTES-MCT"):
            self.assertNotIn(forbidden, html)

    def test_all_local_templates_parse(self):
        for template in (Path(app.root_path) / "templates").glob("*.html"):
            with self.subTest(template=template.name):
                app.jinja_env.parse(template.read_text(encoding="utf-8"))
