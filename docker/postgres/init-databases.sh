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

SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'service_database') \gexec
SELECT format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', :'service_database', :'service_user') \gexec
SQL
}

create_role_and_database "$API_DB_USER" "$API_DB_PASSWORD" "$API_DB_NAME"
create_role_and_database "$API_DB_USER" "$API_DB_PASSWORD" "$API_TEST_DB_NAME"
create_role_and_database "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD" "$PAYMENT_DB_NAME"
create_role_and_database "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD" "$PAYMENT_TEST_DB_NAME"
create_role_and_database "$NOTIFICATION_DB_USER" "$NOTIFICATION_DB_PASSWORD" "$NOTIFICATION_DB_NAME"
create_role_and_database "$NOTIFICATION_DB_USER" "$NOTIFICATION_DB_PASSWORD" "$NOTIFICATION_TEST_DB_NAME"

psql --set=ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=bootstrap_database="$POSTGRES_DB" <<-'SQL'
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'bootstrap_database') \gexec
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;
SQL

for api_database in "$API_DB_NAME" "$API_TEST_DB_NAME"; do
  psql --set=ON_ERROR_STOP=1 \
    --username "$POSTGRES_USER" \
    --dbname "$api_database" <<-'SQL'
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
SQL
done
