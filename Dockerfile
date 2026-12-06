
FROM php:8.3-apache

# Install SQLite support
RUN docker-php-ext-install pdo_sqlite

# Enable Apache modules
RUN a2enmod rewrite headers

# Configure Apache for Render's port 10000
RUN sed -ri 's/^Listen 80$/Listen 10000/' /etc/apache2/ports.conf \
    && sed -ri 's/<VirtualHost \*:80>/<VirtualHost *:10000>/' \
    /etc/apache2/sites-available/000-default.conf

# Copy only the API files
COPY api/ /var/www/html/api/

# Prepare database directory
RUN mkdir -p /var/data \
    && chown -R www-data:www-data /var/www/html

EXPOSE 10000

# Start Apache
CMD ["bash", "-lc", "mkdir -p /var/data && chown -R www-data:www-data /var/data && exec apache2-foreground"]
