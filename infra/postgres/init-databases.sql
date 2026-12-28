-- PostgreSQL 17 initialization script for Cinema Ticket Booking System (SOA)
-- Creates 3 strictly isolated databases (+ test databases) and 3 least-privilege service roles.
-- Requires psql variables (passed via `psql -v`):
--   api_db_password, payment_db_password, notification_db_password
-- Example:
--   psql -v ON_ERROR_STOP=1 \
--     -v api_db_password="$API_DB_PASSWORD" \
--     -v payment_db_password="$PAYMENT_DB_PASSWORD" \
--     -v notification_db_password="$NOTIFICATION_DB_PASSWORD" \
--     -f infra/postgres/init-databases.sql

\set ON_ERROR_STOP on

-- 1. Create least-privilege service roles (idempotent, safely escaped via format(%L))
SELECT format('CREATE ROLE api_user LOGIN PASSWORD %L', :'api_db_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'api_user') \gexec

SELECT format('CREATE ROLE payment_user LOGIN PASSWORD %L', :'payment_db_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'payment_user') \gexec

SELECT format('CREATE ROLE notification_user LOGIN PASSWORD %L', :'notification_db_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'notification_user') \gexec

-- 2. Create isolated databases (dev + test) owned by each service role (idempotent)
SELECT 'CREATE DATABASE cinema_api OWNER api_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cinema_api') \gexec
SELECT 'CREATE DATABASE cinema_api_test OWNER api_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cinema_api_test') \gexec

SELECT 'CREATE DATABASE cinema_payment OWNER payment_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cinema_payment') \gexec
SELECT 'CREATE DATABASE cinema_payment_test OWNER payment_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cinema_payment_test') \gexec

SELECT 'CREATE DATABASE cinema_notification OWNER notification_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cinema_notification') \gexec
SELECT 'CREATE DATABASE cinema_notification_test OWNER notification_user ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cinema_notification_test') \gexec

-- 3. Enforce strict SOA database isolation (revoke PUBLIC connect)
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;

REVOKE ALL ON DATABASE cinema_api FROM PUBLIC;
REVOKE ALL ON DATABASE cinema_api_test FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE cinema_api TO api_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_api_test TO api_user;

REVOKE ALL ON DATABASE cinema_payment FROM PUBLIC;
REVOKE ALL ON DATABASE cinema_payment_test FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE cinema_payment TO payment_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_payment_test TO payment_user;

REVOKE ALL ON DATABASE cinema_notification FROM PUBLIC;
REVOKE ALL ON DATABASE cinema_notification_test FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE cinema_notification TO notification_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_notification_test TO notification_user;

-- 4. Enable required PostgreSQL 17 extensions on cinema_api (and test DB)
\connect cinema_api
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
GRANT ALL ON SCHEMA public TO api_user;

\connect cinema_api_test
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
GRANT ALL ON SCHEMA public TO api_user;

\connect cinema_payment
GRANT ALL ON SCHEMA public TO payment_user;

\connect cinema_payment_test
GRANT ALL ON SCHEMA public TO payment_user;

\connect cinema_notification
GRANT ALL ON SCHEMA public TO notification_user;

\connect cinema_notification_test
GRANT ALL ON SCHEMA public TO notification_user;
