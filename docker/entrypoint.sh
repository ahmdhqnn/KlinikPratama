#!/bin/sh
set -e

# Cache dan log ditulis oleh PHP-FPM sebagai www-data (uid 82). Bila langkah
# berikut berjalan sebagai root, berkas cache jadi milik root dan proses FPM
# tidak bisa menimpanya pada restart berikutnya — situs jatuh ke 500.
APP_UID="${APP_UID:-82}"
APP_GID="${APP_GID:-82}"

mkdir -p bootstrap/cache storage/framework/cache storage/framework/sessions \
    storage/framework/views storage/framework/testing storage/logs
chown -R "$APP_UID:$APP_GID" bootstrap/cache storage/framework storage/logs

# Laravel membaca .env sebagai proses FPM. Berkas yang tidak terbaca (mis. 640
# milik root:root) membuat config ter-cache tanpa APP_KEY dan setiap request
# gagal dengan MissingAppKeyException. Gagal cepat dengan pesan yang jelas.
if ! su -p -s /bin/sh -c 'test -r .env' www-data 2>/dev/null; then
    echo "[entrypoint] .env tidak dapat dibaca oleh www-data (uid $APP_UID)." >&2
    echo "[entrypoint] Jalankan: chgrp -R $APP_GID .env && chmod 640 .env" >&2
    exit 1
fi

php artisan optimize:clear
# Refuse a schema without its migration ledger: `migrate` would fail on every
# restart and the container would crash-loop instead of surfacing the problem.
php artisan clinic:verify-database || {
    echo "[entrypoint] Database not in a migratable state; refusing to start." >&2
    exit 1
}
php artisan migrate --force
php artisan storage:link --quiet || true

# Bangun cache sebagai pemilik berkas, bukan root, agar restart berikutnya
# tidak menemui berkas cache yang tidak bisa ditimpa.
su -p -s /bin/sh -c 'php artisan optimize' www-data
chown -R "$APP_UID:$APP_GID" bootstrap/cache storage/framework storage/logs

exec php-fpm
