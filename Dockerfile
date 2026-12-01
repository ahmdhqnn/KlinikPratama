FROM php:8.4-fpm-alpine

RUN apk add --no-cache libpng libjpeg-turbo libwebp freetype libzip icu-libs postgresql-client \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS libpng-dev libjpeg-turbo-dev libwebp-dev freetype-dev libzip-dev icu-dev postgresql-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg --with-webp \
    && docker-php-ext-install -j"$(nproc)" gd zip intl pdo_pgsql pgsql \
    && apk del .build-deps

COPY docker/php.ini /usr/local/etc/php/conf.d/zz-klinik.ini
COPY docker/php-fpm.conf /usr/local/etc/php-fpm.d/zz-klinik.conf

WORKDIR /var/www/html

EXPOSE 9000
CMD ["php-fpm"]
