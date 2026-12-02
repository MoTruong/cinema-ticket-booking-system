# `services/notification` — Database Module (`cinema_notification`)

## Chức năng

Quản lý kết nối Knex 3, migration khởi tạo và seed khung cho CSDL cô lập của dịch vụ gửi email & vé điện tử QR (`services/notification`).

## Bảng dữ liệu sở hữu (1 bảng)

- `notification_logs` (nhật ký gửi email qua Mailpit, có `event_id` idempotency và `request_id` truy vết xuyên dịch vụ)

## Biến môi trường bắt buộc

- `NOTIFICATION_DATABASE_URL` (hoặc `NOTIFICATION_TEST_DATABASE_URL` khi `NODE_ENV=test`)
- `DB_POOL_MIN`, `DB_POOL_MAX`, `DB_STATEMENT_TIMEOUT_MS`

## Cách chạy Migration & Seed

```bash
# Từ thư mục services/notification
npx knex --knexfile ./knexfile.js migrate:latest
npx knex --knexfile ./knexfile.js seed:run
npx knex --knexfile ./knexfile.js migrate:rollback
```
