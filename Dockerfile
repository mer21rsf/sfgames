
FROM php:8.3-apache

# Install SQLite development libraries
RUN apt-get update && apt-get install -y --no-install-recommends \
    libsqlite3-dev \
    && rm -rf /var/lib/apt/lists/*

# Install PHP SQLite extension
RUN docker-php-ext-install pdo_sqlite

# Enable Apache modules
RUN a2enmod rewrite headers

# Configure Apache to listen on Render port 10000
RUN sed -ri 's/^Listen 80$/Listen 10000/' /etc/apache2/ports.conf \
    && sed -ri 's/<VirtualHost \*:80>/<VirtualHost *:10000>/' \
    /etc/apache2/sites-available/000-default.conf

# Copy PHP API
COPY api/ /var/www/html/api/

# Create database directory
RUN mkdir -p /var/data \
    && chown -R www-data:www-data /var/www/html

EXPOSE 10000

# Start Apache
CMD ["bash", "-lc", "mkdir -p /var/data && chown -R www-data:www-data /var/data && exec apache2-foreground"]
