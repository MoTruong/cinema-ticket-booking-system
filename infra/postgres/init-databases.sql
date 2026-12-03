-- PostgreSQL 17 initialization script for Cinema Ticket Booking System (SOA)
-- Creates 3 strictly isolated databases (+ test databases) and 3 least-privilege service roles.
-- NOTE: Passwords below are LOCAL DOCKER DEV defaults only (matching .env.example).
-- Production MUST provision separate credentials via environment/secret manager.

-- 1. Create least-privilege service roles
CREATE ROLE api_user LOGIN PASSWORD 'dev_api_password_change_me';
CREATE ROLE payment_user LOGIN PASSWORD 'dev_payment_password_change_me';
CREATE ROLE notification_user LOGIN PASSWORD 'dev_notification_password_change_me';

-- 2. Create isolated databases (dev + test) owned by each service role
CREATE DATABASE cinema_api OWNER api_user ENCODING 'UTF8';
CREATE DATABASE cinema_api_test OWNER api_user ENCODING 'UTF8';

CREATE DATABASE cinema_payment OWNER payment_user ENCODING 'UTF8';
CREATE DATABASE cinema_payment_test OWNER payment_user ENCODING 'UTF8';

CREATE DATABASE cinema_notification OWNER notification_user ENCODING 'UTF8';
CREATE DATABASE cinema_notification_test OWNER notification_user ENCODING 'UTF8';

-- 3. Enforce strict SOA database isolation (revoke PUBLIC connect)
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
GRANT ALL ON SCHEMA public TO api_user;

\connect cinema_api_test
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
GRANT ALL ON SCHEMA public TO api_user;

\connect cinema_payment
GRANT ALL ON SCHEMA public TO payment_user;

\connect cinema_payment_test
GRANT ALL ON SCHEMA public TO payment_user;

\connect cinema_notification
GRANT ALL ON SCHEMA public TO notification_user;

\connect cinema_notification_test
GRANT ALL ON SCHEMA public TO notification_user;
