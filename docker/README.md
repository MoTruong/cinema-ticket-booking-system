# Docker Bootstrap Scripts (`docker/postgres`)

Thư mục này chứa script khởi tạo và kiểm tra cô lập database PostgreSQL 17 cho Docker Compose:

- `init-databases.sh`: Tự động chạy khi container `postgres` khởi tạo lần đầu để tạo role, database cô lập cho 3 dịch vụ và bật 3 extension (`btree_gist`, `pg_trgm`, `unaccent`).
- `verify-bootstrap.sh`: Kiểm tra 6 kết nối hợp lệ, 12 kết nối chéo bị từ chối và xác nhận đủ 3 extension trên `cinema_api` / `cinema_api_test`.

```bash
docker compose cp docker/postgres/verify-bootstrap.sh postgres:/tmp/ctbs-verify-bootstrap.sh
docker compose exec -T postgres sh /tmp/ctbs-verify-bootstrap.sh
```
