import { CircleCheck, CircleX } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { AUTH_SUBMIT_CLASS } from '@/components/auth/auth-styles';
import { buttonVariants } from '@/components/ui/button';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useResetPasswordMutation } from '@/hooks/use-auth-mutations';
import { useFormMutation } from '@/hooks/use-form-mutation';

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

const resetValuesSchema = z
  .object({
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

export function ResetPasswordPanel() {
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const [done, setDone] = useState(false);
  const resetMutation = useResetPasswordMutation();

  const form = useFormMutation<ResetPasswordValues>({
    schema: resetValuesSchema,
    allowedFields: ['newPassword'],
    mutateAsync: (values) => resetMutation.mutateAsync({ token, newPassword: values.newPassword }),
    onSuccess: () => setDone(true),
  });

  if (!token) return <ResetPasswordResult ok={false} />;
  if (done) return <ResetPasswordResult ok />;
  return (
    <ResetPasswordForm
      onSubmit={(values) => void form.submit(values)}
      isPending={form.isPending}
      errors={form.errors}
      formError={form.formError}
    />
  );
}
