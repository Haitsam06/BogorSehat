# ---------------------------------------------------------------------------
# Backend Laravel — PHP 8.3 + Apache (mod_php), satu proses untuk 2 GB RAM.
#
# Dipilih Apache+mod_php alih-alih php-fpm+nginx karena hanya perlu satu
# proses web: di VPS 2 GB, setiap worker php-fpm tambahan memakan ~40 MB.
# ---------------------------------------------------------------------------
FROM composer:2 AS vendor

WORKDIR /app

COPY backend/composer.json backend/composer.lock ./

# Tanpa dev dependency: phpunit/pint tidak dipakai saat runtime, dan
# `--no-scripts` menghindari `artisan` dijalankan sebelum APP_KEY ada.
RUN composer install \
        --no-dev \
        --no-scripts \
        --no-autoloader \
        --prefer-dist \
        --no-interaction

COPY backend/ ./

RUN composer dump-autoload --no-dev --optimize --classmap-authoritative --no-scripts


FROM php:8.3-apache AS runtime

# Ekstensi tambahan yang benar-benar perlu dikompilasi:
#   gd    -> imagewebp() di UploadController dan ImportFaskesImages
#   zip   -> paket composer (dist tanpa ext-zip memakai unzip, tapi Laravel
#            memanfaatkan ZipArchive untuk beberapa helper)
#   intl  -> validasi locale/format angka Laravel
#
# `pdo_sqlite`, `sqlite3`, `mbstring`, dan `opcache` SUDAH aktif di image
# resmi php:8.3-apache — mendaftarkannya lagi ke docker-php-ext-install gagal
# karena direktori sumbernya tidak disertakan ("Package sqlite3 not found").
RUN apt-get update && apt-get install -y --no-install-recommends \
        libpng-dev \
        libjpeg62-turbo-dev \
        libfreetype6-dev \
        libwebp-dev \
        libzip-dev \
        libicu-dev \
        unzip \
    && docker-php-ext-configure gd --with-freetype --with-jpeg --with-webp \
    && docker-php-ext-install -j"$(nproc)" gd zip intl \
    && apt-get purge -y --auto-remove \
    && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*

# mod_rewrite untuk public/.htaccess (Authorization header + trailing slash).
RUN a2enmod rewrite \
    && echo "ServerName localhost" > /etc/apache2/conf-available/servername.conf \
    && a2enconf servername

COPY backend/docker/apache.conf /etc/apache2/sites-available/000-default.conf
COPY backend/docker/php.ini /usr/local/etc/php/conf.d/zz-app.ini
COPY backend/docker/entrypoint.sh /usr/local/bin/entrypoint
RUN chmod +x /usr/local/bin/entrypoint

WORKDIR /var/www/html

# Kode aplikasi. `vendor/` diambil dari stage composer, bukan dari mesin lokal.
COPY --from=vendor --chown=www-data:www-data /app /var/www/html

# Seeder membaca CSV lewat `base_path('../…')`, yaitu direktori induk aplikasi.
# Di container app ada di /var/www/html, jadi induknya /var/www — dan itu satu
# tingkat di luar folder yang di-COPY. Tanpa penyalinan ini seed gagal dengan
# "Required seed CSV not found".
COPY faskes_final.csv master_spesialisasi_final.csv master_sarana_penunjang_final.csv /var/www/

# Apache default listen di 80; diubah ke 8080 supaya port container tidak
# bertabrakan dengan apa pun di host. Caddy yang mengarahkan ke sini.
RUN sed -ri 's/^Listen 80$/Listen 8080/' /etc/apache2/ports.conf

# 335 foto galeri (33 MB) ikut di commit tetapi TIDAK dipakai dari dalam image:
# saat runtime `storage/` di-mount sebagai volume sehingga isinya tertutup.
# Salinan di bawah dipakai entrypoint untuk memulihkan volume yang masih kosong.
#
# Urutannya penting: galeri dipindah keluar lebih dulu, baru `chown -R`
# dijalankan. Kalau dibalik, layer `chown` menyalin ulang 33 MB galeri dan
# ukuran image membengkak ~100 MB.
RUN mkdir -p /usr/share/bogorsehat \
    && mv storage/app/public/uploads/faskes /usr/share/bogorsehat/faskes-seed

# Bentuk direktori yang dibutuhkan Laravel saat runtime. `database.sqlite`
# sengaja tidak dibuat di sini — entrypoint yang menyiapkannya agar volume
# bisa di-mount di atasnya tanpa kehilangan file.
#
# `.env` juga tidak disalin dari mesin lokal: semua konfigurasi datang dari
# environment container.
RUN mkdir -p \
        storage/app/public/uploads/faskes \
        storage/app/public/uploads/diskusi \
        storage/app/public/uploads/tanggapan \
        storage/app/public/uploads/komentar \
        storage/app/public/uploads/profile \
        storage/framework/cache/data \
        storage/framework/sessions \
        storage/framework/views \
        storage/logs \
        bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache \
    && chmod -R ug+rwX storage bootstrap/cache

EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/entrypoint"]
CMD ["apache2-foreground"]
