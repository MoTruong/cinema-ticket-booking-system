#!/bin/sh
set -eu

create_role_and_database() {
  service_user="$1"
  service_password="$2"
  service_database="$3"

  psql --set=ON_ERROR_STOP=1 \
    --username "$POSTGRES_USER" \
    --dbname "$POSTGRES_DB" \
    --set=service_user="$service_user" \
    --set=service_password="$service_password" \
    --set=service_database="$service_database" <<-'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'service_user', :'service_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = :'service_user') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'service_database', :'service_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'service_database') \gexec
SQL
}

create_role_and_database "$API_DB_USER" "$API_DB_PASSWORD" "$API_DB_NAME"
create_role_and_database "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD" "$PAYMENT_DB_NAME"
create_role_and_database "$NOTIFICATION_DB_USER" "$NOTIFICATION_DB_PASSWORD" "$NOTIFICATION_DB_NAME"
