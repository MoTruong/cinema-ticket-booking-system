#!/bin/sh
set -eu
export LC_ALL=C

verify_role() {
  role="$1"
  password="$2"
  own_runtime="$3"
  own_test="$4"

  for db in "$API_DB_NAME" "$API_TEST_DB_NAME" "$PAYMENT_DB_NAME" "$PAYMENT_TEST_DB_NAME" "$NOTIFICATION_DB_NAME" "$NOTIFICATION_TEST_DB_NAME"; do
    if result="$(PGPASSWORD="$password" psql -X -w -h 127.0.0.1 -U "$role" -d "$db" -Atc 'SELECT 1' 2>&1)"; then
      if [ "$db" != "$own_runtime" ] && [ "$db" != "$own_test" ]; then
        printf '%s unexpectedly connected to %s\n' "$role" "$db" >&2
        exit 1
      fi
    else
      case "$result" in
        *"permission denied for database"*)
          if [ "$db" != "$own_runtime" ] && [ "$db" != "$own_test" ]; then
            continue
          fi
          ;;
      esac
      printf 'Unexpected connection failure for %s on %s\n' "$role" "$db" >&2
      exit 1
    fi
  done
}

verify_role "$API_DB_USER" "$API_DB_PASSWORD" "$API_DB_NAME" "$API_TEST_DB_NAME"
verify_role "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD" "$PAYMENT_DB_NAME" "$PAYMENT_TEST_DB_NAME"
verify_role "$NOTIFICATION_DB_USER" "$NOTIFICATION_DB_PASSWORD" "$NOTIFICATION_DB_NAME" "$NOTIFICATION_TEST_DB_NAME"

for db in "$API_DB_NAME" "$API_TEST_DB_NAME"; do
  extensions="$(PGPASSWORD="$API_DB_PASSWORD" psql -X -w -h 127.0.0.1 -U "$API_DB_USER" -d "$db" \
    -Atc "SELECT count(*) FROM pg_extension WHERE extname IN ('btree_gist', 'pg_trgm', 'unaccent')")"
  if [ "$extensions" != 3 ]; then
    printf 'Missing required extensions on %s (expected btree_gist, pg_trgm, unaccent)\n' "$db" >&2
    exit 1
  fi
done

printf 'Verified 6 allowed connections, 12 denied cross-service connections, and all 3 API extensions.\n'
