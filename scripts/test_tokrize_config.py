"""Configuration regression checks without databases, mail or network calls."""
import importlib.util
import os
from pathlib import Path
import unittest
from unittest.mock import patch


def load_config(values):
    environment = {"MOBILIC_ENV": "dev", **values}
    with patch.dict(os.environ, environment, clear=True):
        spec = importlib.util.spec_from_file_location(
            "isolated_config", Path(__file__).resolve().parents[1] / "config.py"
        )
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module


class TokrizeConfigTests(unittest.TestCase):
    def test_false_does_not_disable_email(self):
        for value in ("false", "0", "no", "", " FALSE "):
            with self.subTest(value=value):
                self.assertFalse(load_config({"DISABLE_EMAIL": value}).Config.DISABLE_EMAIL)

    def test_true_disables_email(self):
        self.assertTrue(load_config({"DISABLE_EMAIL": "true"}).Config.DISABLE_EMAIL)

    def test_invalid_boolean_fails(self):
        with self.assertRaises(ValueError):
            load_config({"DISABLE_EMAIL": "maybe"})

    def test_newsletter_false_is_false(self):
        self.assertFalse(load_config({"ENABLE_NEWSLETTER_SUBSCRIPTION": "false"}).Config.ENABLE_NEWSLETTER_SUBSCRIPTION)

    def test_production_redirect_uses_own_host(self):
        module = load_config({"FRONTEND_URL": "https://tokrize.com"})
        self.assertEqual(module.ProdConfig.TRUSTED_REDIRECT_DOMAINS, {"tokrize.com"})
        self.assertEqual(module.ProdConfig.CORS_ORIGINS, ["https://tokrize.com"])

    def test_insecure_or_missing_frontend_not_trusted(self):
        for value in ("", "http://tokrize.com", "https://user@tokrize.com"):
            self.assertEqual(load_config({"FRONTEND_URL": value}).ProdConfig.TRUSTED_REDIRECT_DOMAINS, set())

    def test_production_password_bypass_remains_forbidden(self):
        with self.assertRaises(RuntimeError):
            load_config({"MOBILIC_ENV": "prod", "JWT_SECRET_KEY": "synthetic-test-only", "DISABLE_PASSWORD_CHECK": "true"})


if __name__ == "__main__":
    unittest.main()
