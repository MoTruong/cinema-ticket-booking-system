import { describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../src/lib/api-client';
import { applyApiFormErrors } from '../src/lib/form-errors';

describe('applyApiFormErrors', () => {
  it('maps array details onto allowed react-hook-form fields', () => {
    const setError = vi.fn();
    const err = new ApiClientError(422, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
      { path: ['email'], message: 'Email đã tồn tại' },
      { field: 'password', message: 'Mật khẩu quá yếu' },
      { field: 'unknownField', message: 'Should be ignored' },
    ]);

    const formMsg = applyApiFormErrors(err, setError as never, ['email', 'password']);

    expect(formMsg).toBe('Dữ liệu không hợp lệ');
    expect(setError).toHaveBeenCalledTimes(2);
    expect(setError).toHaveBeenCalledWith('email', { type: 'server', message: 'Email đã tồn tại' });
    expect(setError).toHaveBeenCalledWith('password', {
      type: 'server',
      message: 'Mật khẩu quá yếu',
    });
  });

  it('maps fieldErrors object onto allowed fields', () => {
    const setError = vi.fn();
    const err = new ApiClientError(400, 'BAD_REQUEST', 'Kiểm tra lại thông tin', {
      fieldErrors: {
        currentPassword: ['Mật khẩu hiện tại không đúng'],
      },
    });

    const formMsg = applyApiFormErrors(err, setError as never, ['currentPassword', 'newPassword']);

    expect(formMsg).toBe('Kiểm tra lại thông tin');
    expect(setError).toHaveBeenCalledWith('currentPassword', {
      type: 'server',
      message: 'Mật khẩu hiện tại không đúng',
    });
  });
});
