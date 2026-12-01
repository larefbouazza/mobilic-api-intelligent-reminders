#!/bin/sh
set -eu
python -m scripts.check_production
exec "$@"
