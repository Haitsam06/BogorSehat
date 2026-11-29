#!/bin/sh
# ---------------------------------------------------------------------------
# Startup backend. Dijalankan setiap container hidup, jadi semua langkah di
# sini idempoten: aman dijalankan berulang pada volume yang sama.
# ---------------------------------------------------------------------------
set -eu

APP_DIR=/var/www/html
cd "$APP_DIR"

log() { printf '[entrypoint] %s\n' "$*"; }

# --- Pastikan direktori runtime ada (volume bisa menimpa isi image) ---------
mkdir -p \
    storage/app/public/uploads/faskes \
    storage/app/public/uploads/diskusi \
    storage/app/public/uploads/tanggapan \
    storage/app/public/uploads/komentar \
    storage/app/public/uploads/profile \
    storage/framework/cache/data \
    storage/framework/sessions \
    storage/framework/views \
    storage/logs \
    bootstrap/cache

# --- Pulihkan galeri bawaan ------------------------------------------------
# Foto faskes ikut di image tetapi tertutup volume. Disalin hanya bila volume
# belum punya gambar sama sekali, supaya foto yang dihapus admin tidak muncul
# kembali setiap restart.
GALERI_SEED=/usr/share/bogorsehat/faskes-seed
if [ -d "$GALERI_SEED" ] && [ -z "$(ls -A storage/app/public/uploads/faskes 2>/dev/null)" ]; then
    cp -a "$GALERI_SEED/." storage/app/public/uploads/faskes/
    log "Galeri bawaan dipulihkan ke volume ($(find storage/app/public/uploads/faskes -type f | wc -l) file)."
fi

# --- APP_KEY ---------------------------------------------------------------
# Disimpan sebagai file di dalam `storage/` (yang di-mount sebagai volume)
# supaya kunci tetap sama setelah restart — kalau berubah, semua token API
# dan sesi yang sudah terbit jadi tidak valid.
#
# Urutan prioritas: environment APP_KEY -> file kunci -> buat baru.
KEY_FILE=storage/app/.app_key
if [ -z "${APP_KEY:-}" ]; then
    if [ -s "$KEY_FILE" ]; then
        APP_KEY="$(cat "$KEY_FILE")"
    else
        APP_KEY="base64:$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
        printf '%s' "$APP_KEY" > "$KEY_FILE"
        chmod 600 "$KEY_FILE"
        log "APP_KEY baru dibuat dan disimpan di $KEY_FILE."
    fi
    export APP_KEY
fi


# --- Database SQLite -------------------------------------------------------
DB_PATH="${DB_DATABASE:-$APP_DIR/database/database.sqlite}"
DB_DIR="$(dirname "$DB_PATH")"
mkdir -p "$DB_DIR"

# Penanda "database baru" dibaca SEBELUM file disentuh. Setelah migrasi, kondisi
# ini diperiksa ulang lewat jumlah baris `faskes` — kalau seed sebelumnya gagal
# (mis. CSV belum ada), container berikutnya masih bisa memperbaikinya.
DB_BARU=0
if [ ! -s "$DB_PATH" ]; then
    DB_BARU=1
    touch "$DB_PATH"
    log "Database SQLite baru dibuat di $DB_PATH."
fi
chown -R www-data:www-data "$DB_DIR" storage bootstrap/cache
chmod -R ug+rwX storage bootstrap/cache "$DB_DIR"

# --- Storage link (uploads/... -> public/storage) ---------------------------
if [ ! -e public/storage ]; then
    php artisan storage:link --no-interaction >/dev/null 2>&1 \
        && log "storage:link dibuat." \
        || log "storage:link dilewati (sudah ada atau gagal)."
fi

# --- Migrasi ---------------------------------------------------------------
log "Menjalankan migrasi..."
php artisan migrate --force --no-interaction

# --- Seed ------------------------------------------------------------------
# Dijalankan bila database baru, atau bila tabel `faskes` masih kosong padahal
# migrasi sudah jalan (kasus seed yang gagal di percobaan sebelumnya).
if [ "${SEED_ON_START:-true}" = "true" ]; then
    JUMLAH_FASKES="$(php artisan tinker --execute 'echo \App\Models\Faskes::count();' 2>/dev/null | tr -dc '0-9')"
    if [ "$DB_BARU" = "1" ] || [ -z "$JUMLAH_FASKES" ] || [ "$JUMLAH_FASKES" = "0" ]; then
        log "Data belum ada (faskes=${JUMLAH_FASKES:-?}) — menjalankan seeder."
        php artisan db:seed --force --no-interaction
    else
        log "Data sudah ada ($JUMLAH_FASKES faskes) — seed dilewati."
    fi
fi

# --- Cache konfigurasi -----------------------------------------------------
# Di-cache setelah migrasi supaya env terbaru terbaca. Kalau ada variabel env
# yang berubah, hapus cache lewat `docker compose exec api php artisan config:clear`.
php artisan config:cache >/dev/null
php artisan route:cache >/dev/null 2>&1 || php artisan route:clear >/dev/null 2>&1 || true
php artisan view:cache >/dev/null 2>&1 || true

# --- Izin akhir ------------------------------------------------------------
# config:cache menulis ke bootstrap/cache sebagai root pada sebagian image.
chown -R www-data:www-data storage bootstrap/cache 2>/dev/null || true

log "Siap. Apache listen di :8080."
exec "$@"
