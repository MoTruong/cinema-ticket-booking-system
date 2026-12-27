import { expect, type Page } from '@playwright/test';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginViaUiOptions extends LoginCredentials {
  expectedUrlPattern?: RegExp;
}

export interface ApiAuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: 'customer' | 'staff' | 'manager' | 'admin';
  cinemaId: string | null;
}

export interface ApiLoginResult {
  accessToken: string;
  user: ApiAuthUser;
}

/**
 * Sign in via the SPA login modal (`/?auth=login`), wait until authentication succeeds,
 * and return the `{ accessToken, user }` payload from the login response.
 */
export async function loginViaUi(page: Page, options: LoginViaUiOptions): Promise<ApiLoginResult> {
  await page.goto('/?auth=login');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible();

  await dialog.getByLabel('Email hoặc số điện thoại').fill(options.email);
  await dialog.getByLabel(/^Mật khẩu(\s*\*)?$/).fill(options.password);

  const [loginRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/auth/login',
    ),
    dialog.getByRole('button', { name: 'Đăng nhập' }).click(),
  ]);

  if (!loginRes.ok()) {
    throw new Error(
      `UI login failed for ${options.email} with HTTP ${loginRes.status()} ${loginRes.statusText()}`,
    );
  }
  const authResult = (await loginRes.json()) as ApiLoginResult;

  await expect(dialog).toBeHidden();
  if (options.expectedUrlPattern) {
    await expect(page).toHaveURL(options.expectedUrlPattern);
  }

  return authResult;
}

/**
 * Obtain an in-memory access token and user DTO directly from `POST /auth/login`.
 */
export async function loginViaApi(
  apiBaseUrl: string,
  credentials: LoginCredentials,
): Promise<ApiLoginResult> {
  const response = await fetch(`${apiBaseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(
      `API login failed for ${credentials.email} with HTTP ${response.status} ${response.statusText}`,
    );
  }

  return (await response.json()) as ApiLoginResult;
}
