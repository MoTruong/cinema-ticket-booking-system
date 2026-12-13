import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useDemoSubmit } from '@/pages/demo-submit';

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

// shortcut: sample user until AuthContext exists; S2-15 reads it from useAuth()
const SAMPLE_USER: ProfileUser = {
  email: 'khachhang@example.com',
  fullName: 'Nguyễn Văn A',
  phone: '0901234567',
  isEmailVerified: true,
};

export function Component() {
  const [profileSaved, setProfileSaved] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const profile = useDemoSubmit<ProfileValues>(() => setProfileSaved(true));
  const password = useDemoSubmit<ChangePasswordValues>(() => setPasswordSaved(true));

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">Hồ sơ cá nhân</h1>
      <ProfileForm
        user={SAMPLE_USER}
        isSaved={profileSaved}
        onSubmit={(values) => {
          setProfileSaved(false);
          profile.submit(values);
        }}
        isPending={profile.isPending}
        errors={profile.errors}
        formError={profile.formError}
      />
      <ChangePasswordForm
        isSaved={passwordSaved}
        onSubmit={(values) => {
          setPasswordSaved(false);
          password.submit(values);
        }}
        isPending={password.isPending}
        errors={password.errors}
        formError={password.formError}
      />
    </section>
  );
}
