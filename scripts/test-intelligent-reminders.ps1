param(
    [switch]$Full
)

$ErrorActionPreference = "Stop"
$apiRoot = Split-Path -Parent $PSScriptRoot
Set-Location $apiRoot

$env:MOBILIC_ENV = "test"
$env:DATABASE_URL = "postgresql://mobilic@127.0.0.1:55432/mobilic-test"
$env:CELERY_BROKER_URL = "redis://127.0.0.1:6379/0"
$env:DISABLE_EMAIL = "true"
$env:DISABLE_PASSWORD_CHECK = "true"
$env:FLASK_APP = "app:app"

$python = Join-Path $apiRoot ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    throw "Create the local backend virtual environment first: .venv\Scripts\python.exe"
}

if ($Full) {
    & $python -m flask test
} else {
    & $python -m flask test app.tests.test_intelligent_reminders
}
exit $LASTEXITCODE
