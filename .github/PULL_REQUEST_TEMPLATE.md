## Liên kết Task Jira

- Mã task: `SCRUM-XXX`

## Mô tả thay đổi

<!-- Tóm tắt ngắn gọn PR này làm gì và tại sao -->

-

## Loại thay đổi

- [ ] `feat`: Tính năng mới
- [ ] `fix`: Sửa lỗi
- [ ] `docs`: Tài liệu
- [ ] `chore`: Cấu hình, hạ tầng, build
- [ ] `refactor`: Tái cấu trúc mã nguồn
- [ ] `test`: Thêm/cập nhật kiểm thử
- [ ] `ci`: Cấu hình CI/CD

## Phạm vi ảnh hưởng

- [ ] `apps/web`
- [ ] `packages/shared`
- [ ] `services/api`
- [ ] `services/payment`
- [ ] `services/notification`
- [ ] Root / Docs / Infra

## Checklist trước khi yêu cầu Review

- [ ] Tên nhánh và các commit tuân thủ quy ước trong `CONTRIBUTING.md` (Conventional Commits + mã Jira).
- [ ] Đã chạy `npm run check` (`format:check`, `lint`, `typecheck`) và `npm test` không lỗi.
- [ ] Không commit file `.env`, mật khẩu, JWT secret, API key hoặc dữ liệu nhạy cảm.
- [ ] Nếu thay đổi API/schema: đã cập nhật đặc tả OpenAPI 3.1 tương ứng và kiểm tra bằng Redocly.
- [ ] Đã tự rà soát diff và đảm bảo PR gọn, đúng phạm vi 1 task Jira.

## Bằng chứng kiểm tra (nếu có)

<!-- Ảnh chụp màn hình UI, kết quả chạy test, hoặc lệnh kiểm tra -->
