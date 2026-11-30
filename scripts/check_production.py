"""Validate essential deployment settings; never print secrets or send requests.

Passing this check is not a production-readiness or legal certification.
"""
import os
import sys
from urllib.parse import urlsplit


def problems(env):
    errors = []
    if env.get("MOBILIC_ENV") != "prod":
        errors.append("MOBILIC_ENV must be prod")
    for key in ("JWT_SECRET_KEY", "HASH_ID_SECRET", "HMAC_SIGNING_KEY", "CONTROL_SIGNING_KEY"):
        value = env.get(key, "")
        if len(value) < 32 or value.lower().startswith(("example", "change", "replace")):
            errors.append(f"{key}: set an independent secret of at least 32 characters")
    for key in ("DATABASE_URL", "CELERY_BROKER_URL", "TOTP_ENCRYPTION_KEY",
                "MAILJET_API_KEY", "MAILJET_API_SECRET", "MAIL_SENDER_ADDRESS",
                "MAIL_CONTACT_ADDRESS", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY",
                "VAPID_CLAIM_EMAIL"):
        if not env.get(key, "").strip():
            errors.append(f"{key}: missing")
    frontend = urlsplit(env.get("FRONTEND_URL", ""))
    if frontend.scheme != "https" or not frontend.hostname or frontend.username:
        errors.append("FRONTEND_URL must be an HTTPS origin")
    elif frontend.hostname.endswith("gouv.fr") or frontend.hostname in {"localhost", "127.0.0.1"}:
        errors.append("FRONTEND_URL must use the independently operated production domain")
    for key in ("DISABLE_EMAIL", "DISABLE_PASSWORD_CHECK", "FLASK_DEBUG"):
        if env.get(key, "").strip().lower() not in {"false", "0", "no"}:
            errors.append(f"{key}: explicitly set false")
    for key in ("MAIL_SENDER_ADDRESS", "MAIL_CONTACT_ADDRESS"):
        value = env.get(key, "")
        if "@" not in value or value.endswith("gouv.fr"):
            errors.append(f"{key}: configure a verified Tokrize address")
    return errors


if __name__ == "__main__":
    failures = problems(os.environ)
    for failure in failures:
        print(f"BLOCKED: {failure}")
    if failures:
        sys.exit(1)
    print("Essential settings present. Still verify mail delivery, HTTPS, roles, backups and phone push before opening access.")
