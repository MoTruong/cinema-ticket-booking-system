// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { LoginPanel } from './LoginPage';

const mockLogin = vi.fn();

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({
    login: mockLogin,
    user: null,
    isAuthenticated: false,
    isLoading: false,
  }),
}));

function renderLogin() {
  return render(
    <MemoryRouter>
      <LoginPanel />
    </MemoryRouter>,
  );
}

describe('LoginPanel (Zod validation & server errors)', () => {
  beforeEach(() => {
    mockLogin.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows Zod validation errors when submitting invalid email and empty password', async () => {
    renderLogin();

    fireEvent.change(screen.getByLabelText(/Email hoặc số điện thoại/i), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    expect(await screen.findByText('Vui lòng nhập email hợp lệ')).toBeTruthy();
    expect(screen.getByText('Vui lòng nhập mật khẩu')).toBeTruthy();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('shows password required error when email is valid but password is empty', async () => {
    renderLogin();

    fireEvent.change(screen.getByLabelText(/Email hoặc số điện thoại/i), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    expect(await screen.findByText('Vui lòng nhập mật khẩu')).toBeTruthy();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('displays server error message when login rejects', async () => {
    mockLogin.mockRejectedValueOnce(new Error('Sai email hoặc mật khẩu'));
    renderLogin();

    fireEvent.change(screen.getByLabelText(/Email hoặc số điện thoại/i), {
      target: { value: 'user@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nhập mật khẩu'), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    expect(await screen.findByText('Sai email hoặc mật khẩu')).toBeTruthy();
    expect(mockLogin).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'Secret123!',
    });
  });

  it('calls login with trimmed email and password on valid submit', async () => {
    mockLogin.mockResolvedValueOnce({ id: 'u1', role: 'customer', email: 'user@example.com' });
    renderLogin();

    fireEvent.change(screen.getByLabelText(/Email hoặc số điện thoại/i), {
      target: { value: '  user@example.com  ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nhập mật khẩu'), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'user@example.com',
        password: 'Secret123!',
      });
    });
  });
});
