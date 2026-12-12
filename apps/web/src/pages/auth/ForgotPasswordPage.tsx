import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { AUTH_LINK_CLASS, AUTH_SUBMIT_CLASS } from '@/components/auth/auth-styles';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useDemoSubmit } from '@/pages/demo-submit';

/** Mirrors ForgotPasswordRequestSchema in @ctbs/shared. */
export interface ForgotPasswordValues {
  email: string;
}

export function ForgotPasswordForm({
  onSubmit,
  isPending,
  errors,
  formError,
}: FormProps<ForgotPasswordValues>) {
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-center">
        Nhập email đã đăng ký, chúng tôi sẽ gửi liên kết đặt lại mật khẩu.
      </p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ email: String(new FormData(e.currentTarget).get('email') ?? '') });
        }}
      >
        <fieldset disabled={isPending} className="space-y-4">
          <FormError>{formError}</FormError>
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Nhập email"
            required
            error={errors?.email}
          />
          <SubmitButton isPending={isPending} className={AUTH_SUBMIT_CLASS}>
            Gửi liên kết
          </SubmitButton>
        </fieldset>
      </form>
      <p className="text-center">
        <Link to="?auth=login" className={AUTH_LINK_CLASS}>
          Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}

/** The API answers the same whether or not the email exists, so the copy must not confirm it. */
export function ForgotPasswordSent({ email }: { email: string }) {
  return (
    <div className="space-y-4 text-center" role="status">
      <MailCheck className="text-primary mx-auto h-12 w-12" aria-hidden />
      <p className="font-semibold">Đã gửi yêu cầu</p>
      <p className="text-muted-foreground">
        Nếu <strong className="text-foreground">{email}</strong> đã đăng ký, bạn sẽ nhận được email
        hướng dẫn đặt lại mật khẩu trong vài phút.
      </p>
      <Link to="?auth=login" className={AUTH_LINK_CLASS}>
        Quay lại đăng nhập
      </Link>
    </div>
  );
}

export function ForgotPasswordPanel() {
  const [sentTo, setSentTo] = useState<string>();
  const demo = useDemoSubmit<ForgotPasswordValues>((values) => setSentTo(values.email));
  if (sentTo) return <ForgotPasswordSent email={sentTo} />;
  return (
    <ForgotPasswordForm
      onSubmit={demo.submit}
      isPending={demo.isPending}
      errors={demo.errors}
      formError={demo.formError}
    />
  );
}
