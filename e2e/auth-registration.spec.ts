import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { extractVerificationLink, waitForEmail } from './helpers/mailpit.js';

test.describe('L2: Account registration, email verification, login, and booking history', () => {
  test('registers a new customer, verifies email via Mailpit, logs in, and views booking history', async ({
    page,
  }) => {
    const uniqueSuffix = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const fullName = `E2E Customer ${uniqueSuffix}`;
    const email = `e2e.customer.${uniqueSuffix}@cinema.local`;
    const phone = '0901234567';
    const password = `E2ePass!${uniqueSuffix}`;

    // 1. Truy cập trang đăng ký
    await page.goto('/?auth=register');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Đăng ký tài khoản' })).toBeVisible();

    // 2. Nhập thông tin người dùng hợp lệ với email duy nhất cho mỗi lần chạy
    await dialog.getByLabel('Họ và tên').fill(fullName);
    await dialog.getByLabel('Email').fill(email);
    await dialog.getByLabel('Số điện thoại').fill(phone);
    await dialog.getByLabel('Nam', { exact: true }).check();
    await dialog.getByLabel('Ngày sinh').fill('1998-05-20');
    await dialog.getByLabel(/^Mật khẩu(\s*\*)?$/).fill(password);
    await dialog.getByLabel('Nhập lại mật khẩu').fill(password);
    await dialog.getByRole('checkbox', { name: /Điều khoản dịch vụ/i }).check();

    // 3. Gửi form đăng ký
    await dialog.getByRole('button', { name: 'Hoàn thành' }).click();

    // 4. Kiểm tra thông báo đăng ký thành công
    const registerStatus = dialog.getByRole('status');
    await expect(registerStatus).toContainText('Kiểm tra email của bạn');
    await expect(registerStatus).toContainText(email);

    // 5. Sử dụng Mailpit API để tìm đúng email xác thực của người dùng vừa đăng ký
    const verificationEmail = await waitForEmail({
      to: email,
      timeoutMs: 30_000,
    });

    // 6. Trích xuất liên kết xác thực từ email
    const verificationUrl = extractVerificationLink(verificationEmail);

    // 7. Mở liên kết và kiểm tra xác thực thành công
    await page.goto(verificationUrl);
    const verifyDialog = page.getByRole('dialog');
    await expect(verifyDialog).toBeVisible();
    const verifyStatus = verifyDialog.getByRole('status');
    await expect(verifyStatus).toContainText('Xác thực thành công');
    await expect(verifyStatus).toContainText('Tài khoản của bạn đã được kích hoạt');

    // 8. Truy cập trang đăng nhập
    await verifyDialog.getByRole('link', { name: 'Đăng nhập' }).click();
    await expect(verifyDialog.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible();

    // 9. Đăng nhập bằng tài khoản vừa tạo
    await verifyDialog.getByLabel('Email hoặc số điện thoại').fill(email);
    await verifyDialog.getByLabel(/^Mật khẩu(\s*\*)?$/).fill(password);
    await verifyDialog.getByRole('button', { name: 'Đăng nhập' }).click();

    // 10. Kiểm tra trạng thái đăng nhập thành công
    await expect(verifyDialog).toBeHidden();
    const accountLink = page.getByRole('link', { name: fullName });
    await expect(accountLink).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();

    // 11. Truy cập trang lịch sử đặt vé
    await accountLink.click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    await page
      .getByRole('navigation', { name: 'Tài khoản' })
      .getByRole('link', { name: 'Lịch sử vé' })
      .click();
    await expect(page).toHaveURL(/\/account\/bookings$/);

    // 12. Tải lại trang (F5) để xác minh khôi phục phiên qua refresh cookie
    await page.reload();
    await expect(page).toHaveURL(/\/account\/bookings$/);
    await expect(page.getByRole('link', { name: fullName })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();

    // 13. Kiểm tra dữ liệu hoặc empty state phù hợp
    await expect(page.getByRole('heading', { name: 'Lịch sử đặt vé' })).toBeVisible();
    await expect(page.getByText('Bạn chưa đặt vé nào.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Đặt vé ngay' })).toBeVisible();
  });
});
