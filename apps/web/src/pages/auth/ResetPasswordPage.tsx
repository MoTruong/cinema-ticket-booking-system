import { CircleCheck, CircleX } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AUTH_SUBMIT_CLASS } from '@/components/auth/auth-styles';
import { buttonVariants } from '@/components/ui/button';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useDemoSubmit } from '@/pages/demo-submit';

/** ResetPasswordRequestSchema minus `token` (read from ?token=), plus the UI-only confirmPassword. */
export interface ResetPasswordValues {
  newPassword: string;
  confirmPassword: string;
}

export function ResetPasswordForm({
  onSubmit,
  isPending,
  errors,
  formError,
}: FormProps<ResetPasswordValues>) {
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({
          newPassword: String(fd.get('newPassword') ?? ''),
          confirmPassword: String(fd.get('confirmPassword') ?? ''),
        });
      }}
    >
      <fieldset disabled={isPending} className="space-y-4">
        <FormError>{formError}</FormError>
        <TextField
          label="Mật khẩu mới"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Nhập mật khẩu mới"
          required
          hint="Tối thiểu 8 ký tự."
          error={errors?.newPassword}
        />
        <TextField
          label="Nhập lại mật khẩu mới"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu mới"
          required
          error={errors?.confirmPassword}
        />
        <SubmitButton isPending={isPending} className={AUTH_SUBMIT_CLASS}>
          Đặt lại mật khẩu
        </SubmitButton>
      </fieldset>
    </form>
  );
}

/** Missing/expired token, or the reset succeeded. */
export function ResetPasswordResult({ ok }: { ok: boolean }) {
  return (
    <div className="space-y-4 text-center" role="status">
      {ok ? (
        <CircleCheck className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
      ) : (
        <CircleX className="text-destructive mx-auto h-12 w-12" aria-hidden />
      )}
      <p className="font-semibold">{ok ? 'Đã đặt lại mật khẩu' : 'Liên kết không hợp lệ'}</p>
      <p className="text-muted-foreground">
        {ok
          ? 'Hãy đăng nhập bằng mật khẩu mới.'
          : 'Liên kết đặt lại mật khẩu bị thiếu hoặc đã hết hạn. Vui lòng gửi yêu cầu mới.'}
      </p>
      <Link
        to={ok ? '?auth=login' : '?auth=forgot-password'}
        className={buttonVariants({ className: AUTH_SUBMIT_CLASS })}
      >
        {ok ? 'Đăng nhập' : 'Gửi lại yêu cầu'}
      </Link>
    </div>
  );
}

export function ResetPasswordPanel() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [done, setDone] = useState(false);
  const demo = useDemoSubmit<ResetPasswordValues>(() => setDone(true));

  if (!token) return <ResetPasswordResult ok={false} />;
  if (done) return <ResetPasswordResult ok />;
  return (
    <ResetPasswordForm
      onSubmit={demo.submit}
      isPending={demo.isPending}
      errors={demo.errors}
      formError={demo.formError}
    />
  );
}
