#!/bin/sh
set -e

php artisan optimize:clear
# Refuse a schema without its migration ledger: `migrate` would fail on every
# restart and the container would crash-loop instead of surfacing the problem.
php artisan clinic:verify-database || {
    echo "[entrypoint] Database not in a migratable state; refusing to start." >&2
    exit 1
}
php artisan migrate --force
php artisan storage:link --quiet || true
php artisan optimize

exec php-fpm
