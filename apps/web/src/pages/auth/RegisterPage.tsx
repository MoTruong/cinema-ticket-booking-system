import { MailCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { AUTH_LINK_CLASS, AUTH_SUBMIT_CLASS } from '@/components/auth/auth-styles';
import { buttonVariants } from '@/components/ui/button';
import { FormError, SubmitButton, TextField, type FormProps } from '@/components/ui/form-field';
import { useRegisterMutation } from '@/hooks/use-auth-mutations';
import { useFormMutation } from '@/hooks/use-form-mutation';

/**
 * RegisterRequestSchema fields from @ctbs/shared, plus UI-only confirmPassword.
 * shortcut: phone (required), gender and dateOfBirth are product decisions the shared schema/API
 * don't have yet (phone is optional there); add them to RegisterRequestSchema before S2-15 wires this.
 */
export interface RegisterValues {
  fullName: string;
  email: string;
  phone: string;
  /** '' until the user picks one. */
  gender: 'male' | 'female' | '';
  /** yyyy-mm-dd from the native date input, '' when empty. */
  dateOfBirth: string;
  password: string;
  confirmPassword: string;
}

const GENDERS = [
  ['male', 'Nam'],
  ['female', 'Nữ'],
] as const;

export function RegisterForm({
  onSubmit,
  isPending,
  errors,
  formError,
}: FormProps<RegisterValues>) {
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const genderErrorId = useId();
  // local yyyy-mm-dd, so a birth date can't be in the future
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <div className="space-y-5">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          onSubmit({
            fullName: String(fd.get('fullName') ?? ''),
            email: String(fd.get('email') ?? ''),
            phone: String(fd.get('phone') ?? ''),
            gender: String(fd.get('gender') ?? '') as RegisterValues['gender'],
            dateOfBirth: String(fd.get('dateOfBirth') ?? ''),
            password: String(fd.get('password') ?? ''),
            confirmPassword: String(fd.get('confirmPassword') ?? ''),
          });
        }}
      >
        <fieldset disabled={isPending} className="space-y-4">
          <FormError>{formError}</FormError>
          <TextField
            label="Họ và tên"
            name="fullName"
            autoComplete="name"
            placeholder="Nhập Họ và tên"
            required
            error={errors?.fullName}
          />
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Nhập Email"
            required
            error={errors?.email}
          />
          <TextField
            label="Số điện thoại"
            name="phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="Nhập Số điện thoại"
            required
            error={errors?.phone}
          />

          <fieldset aria-describedby={errors?.gender ? genderErrorId : undefined}>
            <legend className="sr-only">Giới tính</legend>
            <div className="flex gap-8">
              {GENDERS.map(([value, label]) => (
                <label key={value} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="gender"
                    value={value}
                    required
                    aria-invalid={errors?.gender ? true : undefined}
                    className="accent-primary h-5 w-5"
                  />
                  {label}
                </label>
              ))}
            </div>
            {errors?.gender && (
              <p id={genderErrorId} className="text-destructive mt-1.5 text-xs font-medium">
                {errors.gender}
              </p>
            )}
          </fieldset>

          <TextField
            label="Ngày sinh"
            name="dateOfBirth"
            type="date"
            autoComplete="bday"
            max={today}
            required
            error={errors?.dateOfBirth}
          />
          <TextField
            label="Mật khẩu"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Nhập Mật khẩu"
            required
            error={errors?.password}
          />
          <TextField
            label="Nhập lại mật khẩu"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu"
            required
            error={errors?.confirmPassword}
          />

          <label className="flex cursor-pointer items-start gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="accent-primary mt-0.5 h-5 w-5 shrink-0"
            />
            {/* new tab so the half-filled form is not lost */}
            <span>
              Bằng việc đăng ký tài khoản, tôi đồng ý với{' '}
              <Link
                to="/policies#dieu-khoan-dich-vu"
                target="_blank"
                className="text-primary underline"
              >
                Điều khoản dịch vụ
              </Link>{' '}
              và{' '}
              <Link
                to="/policies#chinh-sach-bao-mat"
                target="_blank"
                className="text-primary underline"
              >
                Chính sách bảo mật
              </Link>{' '}
              của Aura Cinema.
            </span>
          </label>

          <SubmitButton
            isPending={isPending}
            disabled={!acceptedTerms}
            className={AUTH_SUBMIT_CLASS}
          >
            Hoàn thành
          </SubmitButton>
        </fieldset>
      </form>
      <div className="space-y-3 border-t pt-5 text-center">
        <p>Bạn đã có tài khoản?</p>
        <Link
          to="?auth=login"
          className={buttonVariants({ variant: 'outline', className: 'h-12 w-full text-base' })}
        >
          Đăng nhập
        </Link>
      </div>
    </div>
  );
}

/** Shown after a successful register: the API sends a verification email. */
export function RegisterSuccess({ email }: { email: string }) {
  return (
    <div className="space-y-4 text-center" role="status">
      <MailCheck className="text-primary mx-auto h-12 w-12" aria-hidden />
      <p className="font-semibold">Kiểm tra email của bạn</p>
      <p className="text-muted-foreground">
        Chúng tôi đã gửi liên kết xác thực tới <strong className="text-foreground">{email}</strong>.
        Hãy mở email để kích hoạt tài khoản.
      </p>
      <Link to="?auth=login" className={AUTH_LINK_CLASS}>
        Về đăng nhập
      </Link>
    </div>
  );
}

const registerValuesSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập họ và tên')
      .max(150, 'Họ tên tối đa 150 ký tự'),
    email: z.string().trim().email('Email không đúng định dạng'),
    phone: z
      .string()
      .trim()
      .refine((v) => !v || /^(0|\+84)[0-9]{8,10}$/.test(v), {
        message: 'Số điện thoại Việt Nam không hợp lệ',
      }),
    gender: z.enum(['male', 'female', '']),
    dateOfBirth: z.string(),
    password: z
      .string()
      .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

export function RegisterPanel() {
  const [registeredEmail, setRegisteredEmail] = useState<string>();
  const registerMutation = useRegisterMutation();

  const form = useFormMutation<RegisterValues>({
    schema: registerValuesSchema,
    allowedFields: ['fullName', 'email', 'phone', 'password'],
    mutateAsync: (values) =>
      registerMutation.mutateAsync({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        phone: values.phone || undefined,
      }),
    onSuccess: (_res, values) => setRegisteredEmail(values.email),
  });

  if (registeredEmail) return <RegisterSuccess email={registeredEmail} />;
  return (
    <RegisterForm
      onSubmit={(values) => void form.submit(values)}
      isPending={form.isPending}
      errors={form.errors}
      formError={form.formError}
    />
  );
}
