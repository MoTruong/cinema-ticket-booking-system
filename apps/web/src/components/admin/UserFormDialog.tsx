import { useEffect, useId, useState, type FormEvent } from 'react';
import type { AdminUser, AuthenticatedRole, Cinema, UpdateAdminUserRequest } from '@ctbs/shared';
import { StatusBadge } from '@/components/admin/AdminTable';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError, SubmitButton, TextField, type FieldErrors } from '@/components/ui/form-field';
import { useCreateAdminUserMutation, useUpdateAdminUserMutation } from '@/hooks/use-admin-users';
import {
  buildCreateAdminUserPayload,
  buildUpdateAdminUserPayload,
  describePrivilegedUserChanges,
  mapAdminUserError,
  requiresCinemaScope,
  USER_ROLE_OPTIONS,
  validateCreateAdminUserForm,
  validateEditAdminUserForm,
  type CreateUserFormValues,
  type EditUserFormValues,
} from '@/lib/admin-users-api';

const SELECT_CLASS =
  'border-input bg-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60';

export interface PendingUserUpdateConfirm {
  user: AdminUser;
  formValues: EditUserFormValues;
  payload: UpdateAdminUserRequest;
  changes: string[];
}

interface RoleCinemaFieldsProps {
  role: AuthenticatedRole;
  cinemaId: string;
  cinemas: Cinema[];
  roleDisabled?: boolean;
  roleHint?: string;
  roleError?: string;
  cinemaError?: string;
  onRoleChange: (nextRole: AuthenticatedRole) => void;
  onCinemaChange: (nextCinemaId: string) => void;
}

function RoleCinemaFields({
  role,
  cinemaId,
  cinemas,
  roleDisabled = false,
  roleHint,
  roleError,
  cinemaError,
  onRoleChange,
  onCinemaChange,
}: RoleCinemaFieldsProps) {
  const roleId = useId();
  const cinemaFieldId = useId();
  const needsCinema = requiresCinemaScope(role);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor={roleId} className="text-sm font-medium">
          Vai trò{' '}
          <span className="text-destructive" aria-hidden>
            *
          </span>
        </label>
        <select
          id={roleId}
          className={SELECT_CLASS}
          value={role}
          disabled={roleDisabled}
          aria-invalid={roleError ? true : undefined}
          aria-describedby={roleError ? `${roleId}-error` : roleHint ? `${roleId}-hint` : undefined}
          onChange={(e) => onRoleChange(e.target.value as AuthenticatedRole)}
        >
          {USER_ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {roleHint && !roleError && (
          <p id={`${roleId}-hint`} className="text-muted-foreground text-xs">
            {roleHint}
          </p>
        )}
        {roleError && (
          <p id={`${roleId}-error`} className="text-destructive text-xs font-medium">
            {roleError}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor={cinemaFieldId} className="text-sm font-medium">
          Cụm rạp
          {needsCinema && (
            <span className="text-destructive" aria-hidden>
              {' '}
              *
            </span>
          )}
        </label>
        <select
          id={cinemaFieldId}
          className={SELECT_CLASS}
          value={needsCinema ? cinemaId : ''}
          disabled={!needsCinema}
          aria-invalid={cinemaError ? true : undefined}
          aria-describedby={cinemaError ? `${cinemaFieldId}-error` : `${cinemaFieldId}-hint`}
          onChange={(e) => onCinemaChange(e.target.value)}
        >
          <option value="">
            {needsCinema ? '-- Chọn cụm rạp --' : 'Không áp dụng (toàn chuỗi / khách)'}
          </option>
          {cinemas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.isActive ? c.name : `${c.name} (Tạm đóng)`}
            </option>
          ))}
        </select>
        {!needsCinema && !cinemaError && (
          <p id={`${cinemaFieldId}-hint`} className="text-muted-foreground text-xs">
            Vai trò này không gắn cụm rạp cụ thể.
          </p>
        )}
        {cinemaError && (
          <p id={`${cinemaFieldId}-error`} className="text-destructive text-xs font-medium">
            {cinemaError}
          </p>
        )}
      </div>
    </div>
  );
}

const DEFAULT_CREATE_VALUES: CreateUserFormValues = {
  fullName: '',
  email: '',
  password: '',
  phone: '',
  role: 'staff',
  cinemaId: '',
  isEmailVerified: true,
};

interface CreateUserDialogProps {
  open: boolean;
  cinemas: Cinema[];
  onClose: () => void;
  onCreated: (created: AdminUser) => void;
}

/** Modal form for Admin creating an account and optionally assigning a cinema scope. */
export function CreateUserDialog({ open, cinemas, onClose, onCreated }: CreateUserDialogProps) {
  const createMutation = useCreateAdminUserMutation();
  const verifyCheckboxId = useId();
  const [values, setValues] = useState<CreateUserFormValues>(DEFAULT_CREATE_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<CreateUserFormValues>>({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setValues(DEFAULT_CREATE_VALUES);
    setFieldErrors({});
    setFormError('');
  }, [open]);

  function handleRoleChange(nextRole: AuthenticatedRole) {
    setValues((prev) => ({
      ...prev,
      role: nextRole,
      cinemaId: requiresCinemaScope(nextRole) ? prev.cinemaId : '',
    }));
    setFieldErrors((prev) => ({ ...prev, cinemaId: undefined, role: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const nextErrors = validateCreateAdminUserForm(values);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    try {
      const created = await createMutation.mutateAsync(buildCreateAdminUserPayload(values));
      onCreated(created);
    } catch (err) {
      const mapped = mapAdminUserError(err);
      setFieldErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!createMutation.isPending) onClose();
      }}
      title="Tạo tài khoản mới"
      description="Tạo tài khoản nhân sự hoặc khách hàng và gán vai trò, cụm rạp."
      className="max-w-lg"
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <FormError>{formError}</FormError>

        <TextField
          label="Họ và tên"
          required
          placeholder="Ví dụ: Nguyễn Văn An"
          value={values.fullName}
          error={fieldErrors.fullName}
          onChange={(e) => {
            const fullName = e.target.value;
            setValues((prev) => ({ ...prev, fullName }));
            setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
          }}
        />

        <TextField
          label="Email"
          type="email"
          required
          placeholder="nhanvien@auracinema.vn"
          value={values.email}
          error={fieldErrors.email}
          onChange={(e) => {
            const email = e.target.value;
            setValues((prev) => ({ ...prev, email }));
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Mật khẩu"
            type="password"
            required
            placeholder="Tối thiểu 8 ký tự"
            hint="Tối thiểu 8 ký tự"
            value={values.password}
            error={fieldErrors.password}
            onChange={(e) => {
              const password = e.target.value;
              setValues((prev) => ({ ...prev, password }));
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }}
          />

          <TextField
            label="Số điện thoại"
            placeholder="0901234567"
            hint="Không bắt buộc"
            value={values.phone}
            error={fieldErrors.phone}
            onChange={(e) => {
              const phone = e.target.value;
              setValues((prev) => ({ ...prev, phone }));
              setFieldErrors((prev) => ({ ...prev, phone: undefined }));
            }}
          />
        </div>

        <RoleCinemaFields
          role={values.role}
          cinemaId={values.cinemaId}
          cinemas={cinemas}
          roleError={fieldErrors.role}
          cinemaError={fieldErrors.cinemaId}
          onRoleChange={handleRoleChange}
          onCinemaChange={(cinemaId) => {
            setValues((prev) => ({ ...prev, cinemaId }));
            setFieldErrors((prev) => ({ ...prev, cinemaId: undefined }));
          }}
        />

        <label htmlFor={verifyCheckboxId} className="flex items-center gap-2.5 text-sm">
          <input
            id={verifyCheckboxId}
            type="checkbox"
            checked={values.isEmailVerified}
            onChange={(e) => setValues((prev) => ({ ...prev, isEmailVerified: e.target.checked }))}
            className="border-input accent-primary size-4 rounded"
          />
          <span>Đánh dấu email đã xác thực để đăng nhập ngay</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={createMutation.isPending}
            onClick={onClose}
          >
            Hủy
          </Button>
          <SubmitButton isPending={createMutation.isPending}>Tạo tài khoản</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

interface EditUserDialogProps {
  open: boolean;
  user: AdminUser;
  initialValues?: EditUserFormValues;
  cinemas: Cinema[];
  cinemaNameMap: ReadonlyMap<string, string>;
  isSelf: boolean;
  onClose: () => void;
  onSaved: (updated: AdminUser) => void;
  onRequestPrivilegedConfirm: (confirm: PendingUserUpdateConfirm) => void;
}

function toInitialEditValues(user: AdminUser): EditUserFormValues {
  return {
    fullName: user.fullName,
    phone: user.phone ?? '',
    role: user.role,
    cinemaId: user.cinemaId ?? '',
    isEmailVerified: user.isEmailVerified,
  };
}

/**
 * Modal form for editing user profile metadata, role, and cinema assignment.
 * Privileged role or cinema changes hand off to ConfirmActionDialog before PATCHing.
 */
export function EditUserDialog({
  open,
  user,
  initialValues,
  cinemas,
  cinemaNameMap,
  isSelf,
  onClose,
  onSaved,
  onRequestPrivilegedConfirm,
}: EditUserDialogProps) {
  const updateMutation = useUpdateAdminUserMutation();
  const verifyCheckboxId = useId();
  const [values, setValues] = useState<EditUserFormValues>(
    () => initialValues ?? toInitialEditValues(user),
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<EditUserFormValues>>({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setValues(initialValues ?? toInitialEditValues(user));
    setFieldErrors({});
    setFormError('');
  }, [open, user, initialValues]);

  function handleRoleChange(nextRole: AuthenticatedRole) {
    setValues((prev) => ({
      ...prev,
      role: nextRole,
      cinemaId: requiresCinemaScope(nextRole) ? prev.cinemaId : '',
    }));
    setFieldErrors((prev) => ({ ...prev, cinemaId: undefined, role: undefined }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const nextErrors = validateEditAdminUserForm(values);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = buildUpdateAdminUserPayload(user, values);
    if (!payload) {
      setFormError('Chưa có thông tin nào thay đổi.');
      return;
    }

    const privilegedChanges = describePrivilegedUserChanges(user, payload, cinemaNameMap);
    if (privilegedChanges.length > 0) {
      onRequestPrivilegedConfirm({
        user,
        formValues: values,
        payload,
        changes: privilegedChanges,
      });
      return;
    }

    try {
      const updated = await updateMutation.mutateAsync({ userId: user.id, payload });
      onSaved(updated);
    } catch (err) {
      const mapped = mapAdminUserError(err);
      setFieldErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!updateMutation.isPending) onClose();
      }}
      title="Chỉnh sửa người dùng"
      description="Cập nhật thông tin tài khoản, vai trò và cụm rạp phụ trách."
      className="max-w-lg"
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm">
          <div>
            <div className="text-muted-foreground text-xs">Email tài khoản</div>
            <div className="font-medium">{user.email}</div>
          </div>
          <StatusBadge tone={user.isActive ? 'green' : 'red'}>
            {user.isActive ? 'Hoạt động' : 'Đã khóa'}
          </StatusBadge>
        </div>

        <FormError>{formError}</FormError>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Họ và tên"
            required
            value={values.fullName}
            error={fieldErrors.fullName}
            onChange={(e) => {
              const fullName = e.target.value;
              setValues((prev) => ({ ...prev, fullName }));
              setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
            }}
          />

          <TextField
            label="Số điện thoại"
            placeholder="0901234567"
            value={values.phone}
            error={fieldErrors.phone}
            onChange={(e) => {
              const phone = e.target.value;
              setValues((prev) => ({ ...prev, phone }));
              setFieldErrors((prev) => ({ ...prev, phone: undefined }));
            }}
          />
        </div>

        <RoleCinemaFields
          role={values.role}
          cinemaId={values.cinemaId}
          cinemas={cinemas}
          roleDisabled={isSelf}
          roleHint={
            isSelf ? 'Không thể tự đổi vai trò tài khoản quản trị đang đăng nhập.' : undefined
          }
          roleError={fieldErrors.role}
          cinemaError={fieldErrors.cinemaId}
          onRoleChange={handleRoleChange}
          onCinemaChange={(cinemaId) => {
            setValues((prev) => ({ ...prev, cinemaId }));
            setFieldErrors((prev) => ({ ...prev, cinemaId: undefined }));
          }}
        />

        <label htmlFor={verifyCheckboxId} className="flex items-center gap-2.5 text-sm">
          <input
            id={verifyCheckboxId}
            type="checkbox"
            checked={values.isEmailVerified}
            onChange={(e) => setValues((prev) => ({ ...prev, isEmailVerified: e.target.checked }))}
            className="border-input accent-primary size-4 rounded"
          />
          <span>Email đã xác thực</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={updateMutation.isPending}
            onClick={onClose}
          >
            Hủy
          </Button>
          <SubmitButton isPending={updateMutation.isPending}>Lưu thay đổi</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}
