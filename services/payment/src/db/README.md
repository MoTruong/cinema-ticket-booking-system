# `services/payment` — Database Module (`cinema_payment`)

## Chức năng

Quản lý kết nối Knex 3, migration khởi tạo và seed khung cho CSDL cô lập của dịch vụ thanh toán giả lập (`services/payment`).

## Bảng dữ liệu sở hữu (2 bảng)

- `payment_transactions` (giao dịch thanh toán, có `idempotency_key`, tham chiếu logic `booking_id` không FK)
- `webhook_deliveries` (nhật ký gửi webhook ký HMAC kèm `event_id` chống phát lại và lịch retry)

## Biến môi trường bắt buộc

- `PAYMENT_DATABASE_URL` (hoặc `PAYMENT_TEST_DATABASE_URL` khi `NODE_ENV=test`)
- `DB_POOL_MIN`, `DB_POOL_MAX`, `DB_STATEMENT_TIMEOUT_MS`

## Cách chạy Migration & Seed

```bash
# Từ thư mục services/payment
npx knex --knexfile ./knexfile.js migrate:latest
npx knex --knexfile ./knexfile.js seed:run
npx knex --knexfile ./knexfile.js migrate:rollback
```
