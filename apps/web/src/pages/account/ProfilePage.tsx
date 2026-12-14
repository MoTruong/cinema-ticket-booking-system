import { useState } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useAuth } from '@/contexts/auth-context';
import {
  useAccountProfileQuery,
  useChangePasswordMutation,
  useUpdateProfileMutation,
} from '@/hooks/use-account';
import { useFormMutation } from '@/hooks/use-form-mutation';
import { updateProfileFormSchema } from '@/lib/auth-types';

/** Mirrors UpdateProfileRequestSchema in @ctbs/shared. */
export interface ProfileValues {
  fullName: string;
  phone?: string;
}

/** ChangePasswordRequestSchema fields plus the UI-only confirmPassword. */
export interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/** The AuthUser fields this screen shows. */
export interface ProfileUser {
  email: string;
  fullName: string;
  phone: string | null;
  isEmailVerified: boolean;
}

function SavedNote({ show, children }: { show?: boolean; children: string }) {
  return (
    <p role="status" className="text-sm text-emerald-600">
      {show ? children : ''}
    </p>
  );
}

export function ProfileForm({
  user,
  isSaved,
  onSubmit,
  isPending,
  errors,
  formError,
}: FormProps<ProfileValues> & { user: ProfileUser; isSaved?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Thông tin cá nhân</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            onSubmit({
              fullName: String(fd.get('fullName') ?? ''),
              phone: String(fd.get('phone') ?? '') || undefined,
            });
          }}
        >
          <fieldset disabled={isPending} className="space-y-4">
            <FormError>{formError}</FormError>
            <div className="space-y-1.5">
              <TextField label="Email" type="email" value={user.email} readOnly />
              <Badge variant={user.isEmailVerified ? 'default' : 'outline'}>
                {user.isEmailVerified ? 'Email đã xác thực' : 'Email chưa xác thực'}
              </Badge>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Họ và tên"
                name="fullName"
                autoComplete="name"
                required
                defaultValue={user.fullName}
                error={errors?.fullName}
              />
              <TextField
                label="Số điện thoại"
                name="phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                defaultValue={user.phone ?? ''}
                error={errors?.phone}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton isPending={isPending}>Lưu thay đổi</SubmitButton>
              <SavedNote show={isSaved}>Đã lưu thông tin.</SavedNote>
            </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}

export function ChangePasswordForm({
  isSaved,
  onSubmit,
  isPending,
  errors,
  formError,
}: FormProps<ChangePasswordValues> & { isSaved?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Đổi mật khẩu</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            onSubmit({
              currentPassword: String(fd.get('currentPassword') ?? ''),
              newPassword: String(fd.get('newPassword') ?? ''),
              confirmPassword: String(fd.get('confirmPassword') ?? ''),
            });
          }}
        >
          <fieldset disabled={isPending} className="space-y-4">
            <FormError>{formError}</FormError>
            <TextField
              label="Mật khẩu hiện tại"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              error={errors?.currentPassword}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Mật khẩu mới"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                hint="Tối thiểu 8 ký tự."
                error={errors?.newPassword}
              />
              <TextField
                label="Nhập lại mật khẩu mới"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                error={errors?.confirmPassword}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton isPending={isPending}>Đổi mật khẩu</SubmitButton>
              <SavedNote show={isSaved}>Đã đổi mật khẩu.</SavedNote>
            </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}

const changePasswordValuesSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

export function Component() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const profileQuery = useAccountProfileQuery();
  const updateProfileMutation = useUpdateProfileMutation();
  const changePasswordMutation = useChangePasswordMutation();
  const [profileSaved, setProfileSaved] = useState(false);

  const activeUser: ProfileUser | undefined = profileQuery.data ?? user ?? undefined;

  const profileForm = useFormMutation<ProfileValues>({
    schema: updateProfileFormSchema,
    allowedFields: ['fullName', 'phone'],
    mutateAsync: (values) =>
      updateProfileMutation.mutateAsync({
        fullName: values.fullName,
        phone: values.phone && values.phone.length > 0 ? values.phone : null,
      }),
    onSuccess: () => setProfileSaved(true),
  });

  const passwordForm = useFormMutation<ChangePasswordValues>({
    schema: changePasswordValuesSchema,
    allowedFields: ['currentPassword', 'newPassword'],
    mutateAsync: (values) =>
      changePasswordMutation.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    onSuccess: () => {
      navigate('/?auth=login&passwordChanged=1', { replace: true });
    },
  });

  if (!activeUser) {
    return (
      <section className="space-y-4" aria-busy="true">
        <h1 className="text-2xl font-bold">Hồ sơ cá nhân</h1>
        <div className="bg-muted h-48 animate-pulse rounded-xl border" />
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">Hồ sơ cá nhân</h1>
      <ProfileForm
        user={activeUser}
        isSaved={profileSaved}
        onSubmit={(values) => {
          setProfileSaved(false);
          void profileForm.submit(values);
        }}
        isPending={profileForm.isPending}
        errors={profileForm.errors}
        formError={profileForm.formError}
      />
      <ChangePasswordForm
        onSubmit={(values) => {
          void passwordForm.submit(values);
        }}
        isPending={passwordForm.isPending}
        errors={passwordForm.errors}
        formError={passwordForm.formError}
      />
    </section>
  );
}
