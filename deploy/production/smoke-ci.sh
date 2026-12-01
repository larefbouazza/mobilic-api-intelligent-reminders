#!/usr/bin/env bash
# Disposable, network-isolated CI only. No production credentials or services.
set -euo pipefail
suffix="tokrize-smoke-$$"
network="$suffix-net"
postgres="$suffix-postgres"
redis="$suffix-redis"
web="$suffix-web"
envfile="$(mktemp)"
chmod 600 "$envfile"
cleanup() {
  docker rm -f "$web" "$redis" "$postgres" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -f "$envfile"
}
trap cleanup EXIT
python3 - "$envfile" "$postgres" "$redis" <<'PY'
import base64, secrets, sys
path, postgres, redis = sys.argv[1:]
values = {
    "MOBILIC_ENV": "prod", "FRONTEND_URL": "https://ci.tokrize.invalid",
    "FLASK_DEBUG": "false", "FLASK_SKIP_DOTENV": "1",
    "DISABLE_PASSWORD_CHECK": "false", "DISABLE_EMAIL": "false",
    "ENABLE_NEWSLETTER_SUBSCRIPTION": "false",
    "DATABASE_URL": f"postgresql://ci:ci-local-only@{postgres}:5432/ci",
    "CELERY_BROKER_URL": f"redis://{redis}:6379/0",
    "MAILJET_API_KEY": "ci-not-a-real-key", "MAILJET_API_SECRET": "ci-not-a-real-secret",
    "MAIL_SENDER_ADDRESS": "sender@tokrize.invalid",
    "MAIL_CONTACT_ADDRESS": "support@tokrize.invalid",
    "VAPID_PRIVATE_KEY": "ci-not-a-real-key", "VAPID_PUBLIC_KEY": "ci-not-a-real-key",
    "VAPID_CLAIM_EMAIL": "mailto:support@tokrize.invalid",
    "EXPORT_STORAGE_BACKEND": "db",
    "TOTP_ENCRYPTION_KEY": base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
}
for key in ("JWT_SECRET_KEY", "HASH_ID_SECRET", "HMAC_SIGNING_KEY", "CONTROL_SIGNING_KEY"):
    values[key] = secrets.token_hex(32)
with open(path, "w") as file:
    for key, value in values.items():
        file.write(f"{key}={value}\n")
PY
docker network create --internal "$network" >/dev/null
docker run -d --name "$postgres" --network "$network" \
  -e POSTGRES_USER=ci -e POSTGRES_PASSWORD=ci-local-only -e POSTGRES_DB=ci \
  postgres:16-alpine >/dev/null
docker run -d --name "$redis" --network "$network" redis:7.4-alpine >/dev/null
for i in {1..60}; do
  if docker exec "$postgres" pg_isready -U ci -d ci >/dev/null 2>&1 &&
     docker exec "$redis" redis-cli ping | grep -qx PONG; then break; fi
  sleep 2
done
docker exec "$postgres" pg_isready -U ci -d ci
docker exec "$redis" redis-cli ping | grep -qx PONG
echo "Running migrations against disposable PostgreSQL"
docker run --rm --network "$network" --env-file "$envfile" tokrize-api:ci \
  flask --app app db upgrade
docker run --rm --network "$network" --env-file "$envfile" tokrize-api:ci \
  python -c 'from app import app, db; from app.helpers.redis import get_redis_client; exec("with app.app_context():\n assert db.session.execute(\"SELECT 1\").scalar() == 1\n assert get_redis_client().ping()")'
docker run -d --name "$web" --network "$network" --env-file "$envfile" \
  tokrize-api:ci >/dev/null
probe='import json, urllib.request; r=urllib.request.urlopen("http://127.0.0.1:8000/global-banner",timeout=3); data=json.load(r); assert r.status==200 and isinstance(data.get("enabled"),bool)'
for i in {1..45}; do
  if docker exec "$web" python -c "$probe" >/dev/null 2>&1; then
    echo "Production-mode HTTP + PostgreSQL + Redis smoke checks passed"
    exit 0
  fi
  sleep 2
done
echo "Production-mode HTTP probe failed"
docker logs --tail 80 "$web"
exit 1
