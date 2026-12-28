# Infrastructure PostgreSQL Bootstrap (`infra/postgres`)

Thư mục này chứa script khởi tạo PostgreSQL 17 cho môi trường Managed PostgreSQL (cloud):

- `init-databases.sql`: Tạo 3 role tách biệt (`api_user`, `payment_user`, `notification_user`), 6 database cô lập (`cinema_api`, `cinema_payment`, `cinema_notification` cùng bản `_test`), thu hồi quyền `PUBLIC` (kể cả `template1`) và bật đủ 3 extension (`btree_gist`, `pg_trgm`, `unaccent`) trên `cinema_api` / `cinema_api_test`.

## Cách chạy an toàn (truyền mật khẩu qua biến `psql -v`)

```bash
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -v api_db_password="$API_DB_PASSWORD" \
  -v payment_db_password="$PAYMENT_DB_PASSWORD" \
  -v notification_db_password="$NOTIFICATION_DB_PASSWORD" \
  -f infra/postgres/init-databases.sql
```
