import { CircleCheck, CircleX, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AUTH_SUBMIT_CLASS } from '@/components/auth/auth-styles';
import { buttonVariants } from '@/components/ui/button';
import { useVerifyEmailMutation } from '@/hooks/use-auth-mutations';
import { getApiErrorMessage } from '@/lib/form-errors';

export type VerifyEmailStatus = 'verifying' | 'success' | 'error';

interface VerifyEmailViewProps {
  status: VerifyEmailStatus;
  /** Error detail from the API; a generic message is shown when omitted. */
  errorMessage?: string;
}

export function VerifyEmailView({ status, errorMessage }: VerifyEmailViewProps) {
  return (
    <div className="space-y-4 text-center" role="status" aria-live="polite">
      {status === 'verifying' && (
        <>
          <Loader2 className="text-primary mx-auto h-12 w-12 animate-spin" aria-hidden />
          <p className="text-muted-foreground">Đang xác thực, vui lòng chờ trong giây lát…</p>
        </>
      )}
      {status === 'success' && (
        <>
          <CircleCheck className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
          <p className="font-semibold">Xác thực thành công</p>
          <p className="text-muted-foreground">
            Tài khoản của bạn đã được kích hoạt. Bạn có thể đăng nhập ngay.
          </p>
          <Link to="?auth=login" className={buttonVariants({ className: AUTH_SUBMIT_CLASS })}>
            Đăng nhập
          </Link>
        </>
      )}
      {status === 'error' && (
        <>
          <CircleX className="text-destructive mx-auto h-12 w-12" aria-hidden />
          <p className="font-semibold">Không thể xác thực email</p>
          <p className="text-muted-foreground">
            {errorMessage ?? 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.'}
          </p>
          <Link
            to="?auth=login"
            className={buttonVariants({ variant: 'outline', className: AUTH_SUBMIT_CLASS })}
          >
            Về đăng nhập
          </Link>
        </>
      )}
    </div>
  );
}

export function VerifyEmailPanel() {
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const verifyMutation = useVerifyEmailMutation();
  const triggeredRef = useRef<string | null>(null);
  const [status, setStatus] = useState<VerifyEmailStatus>(token ? 'verifying' : 'error');
  const [errorMessage, setErrorMessage] = useState<string | undefined>(
    token ? undefined : 'Thiếu mã xác thực email trong đường dẫn.',
  );

  useEffect(() => {
    if (!token || triggeredRef.current === token) return;
    triggeredRef.current = token;
    setStatus('verifying');
    setErrorMessage(undefined);

    verifyMutation
      .mutateAsync({ token })
      .then(() => {
        setStatus('success');
      })
      .catch((err) => {
        setStatus('error');
        setErrorMessage(getApiErrorMessage(err, 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.'));
      });
  }, [token, verifyMutation]);

  return <VerifyEmailView status={status} errorMessage={errorMessage} />;
}
