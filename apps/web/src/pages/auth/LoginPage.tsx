import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { AUTH_LINK_CLASS, AUTH_SUBMIT_CLASS } from '@/components/auth/auth-styles';
import { buttonVariants } from '@/components/ui/button';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useAuth } from '@/contexts/auth-context';
import { useFormMutation } from '@/hooks/use-form-mutation';
import { getDefaultHomeByRole, getSafeRedirectTarget } from '@/routes/loaders';

/**
 * identifier = email or phone number, by product decision.
 * shortcut: LoginRequestSchema in @ctbs/shared still takes `email` only, so the API must accept phone before S2-15 wires this.
 */
export interface LoginValues {
  identifier: string;
  password: string;
}

export function LoginForm({ onSubmit, isPending, errors, formError }: FormProps<LoginValues>) {
  return (
    <div className="space-y-5">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          onSubmit({
            identifier: String(fd.get('identifier') ?? ''),
            password: String(fd.get('password') ?? ''),
          });
        }}
      >
        <fieldset disabled={isPending} className="space-y-4">
          <FormError>{formError}</FormError>
          <TextField
            label="Email hoặc số điện thoại"
            name="identifier"
            autoComplete="username"
            placeholder="Nhập email hoặc số điện thoại"
            required
            error={errors?.identifier}
          />
          <TextField
            label="Mật khẩu"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            required
            error={errors?.password}
          />
          <SubmitButton isPending={isPending} className={AUTH_SUBMIT_CLASS}>
            Đăng nhập
          </SubmitButton>
        </fieldset>
      </form>
      <p className="text-center">
        <Link to="?auth=forgot-password" className={AUTH_LINK_CLASS}>
          Quên mật khẩu?
        </Link>
      </p>
      <div className="space-y-3 border-t pt-5 text-center">
        <p>Bạn chưa có tài khoản?</p>
        <Link
          to="?auth=register"
          className={buttonVariants({ variant: 'outline', className: 'h-12 w-full text-base' })}
        >
          Đăng ký
        </Link>
      </div>
    </div>
  );
}

const loginValuesSchema = z.object({
  identifier: z.string().trim().email('Vui lòng nhập email hợp lệ'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128, 'Mật khẩu tối đa 128 ký tự'),
});

export function LoginPanel() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { login } = useAuth();

  const form = useFormMutation<LoginValues, Awaited<ReturnType<typeof login>>>({
    schema: loginValuesSchema,
    allowedFields: ['identifier', 'password'],
    mutateAsync: (values) => login({ email: values.identifier, password: values.password }),
    onSuccess: (user) => {
      const redirectTo = searchParams.get('redirectTo');
      if (redirectTo) {
        navigate(getSafeRedirectTarget(redirectTo, getDefaultHomeByRole(user.role)), {
          replace: true,
        });
        return;
      }
      if (user.role !== 'customer') {
        navigate(getDefaultHomeByRole(user.role), { replace: true });
        return;
      }
      setSearchParams(
        (prev) => {
          prev.delete('auth');
          prev.delete('token');
          prev.delete('passwordChanged');
          return prev;
        },
        { replace: true },
      );
    },
  });

  return (
    <LoginForm
      onSubmit={(values) => void form.submit(values)}
      isPending={form.isPending}
      errors={form.errors}
      formError={form.formError}
    />
  );
}
