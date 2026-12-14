import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/auth-context';
import { ForgotPasswordPanel } from '@/pages/auth/ForgotPasswordPage';
import { LoginPanel } from '@/pages/auth/LoginPage';
import { RegisterPanel } from '@/pages/auth/RegisterPage';
import { ResetPasswordPanel } from '@/pages/auth/ResetPasswordPage';
import { VerifyEmailPanel } from '@/pages/auth/VerifyEmailPage';
import { getDefaultHomeByRole, getSafeRedirectTarget } from '@/routes/loaders';

const VIEWS = {
  login: { title: 'Đăng nhập', Panel: LoginPanel },
  register: { title: 'Đăng ký tài khoản', Panel: RegisterPanel },
  'forgot-password': { title: 'Quên mật khẩu', Panel: ForgotPasswordPanel },
  'verify-email': { title: 'Xác thực email', Panel: VerifyEmailPanel },
  'reset-password': { title: 'Đặt lại mật khẩu', Panel: ResetPasswordPanel },
};

export type AuthView = keyof typeof VIEWS;

export const AUTH_VIEWS = Object.keys(VIEWS) as AuthView[];

/**
 * Auth screens live in a modal over the current page, driven by `?auth=<view>` so links,
 * the Back button and email links (`&token=`) all work. Mounted once in MainLayout.
 */
export function AuthModal() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const view = params.get('auth');
  const current = view && Object.hasOwn(VIEWS, view) ? VIEWS[view as AuthView] : undefined;

  useEffect(() => {
    if (!isAuthenticated || !user || !view || view === 'verify-email' || !current) return;
    const redirectTo = params.get('redirectTo');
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
    setParams(
      (prev) => {
        prev.delete('auth');
        prev.delete('token');
        return prev;
      },
      { replace: true },
    );
  }, [isAuthenticated, user, view, current, params, navigate, setParams]);

  function close() {
    setParams(
      (prev) => {
        prev.delete('auth');
        prev.delete('token');
        return prev;
      },
      { replace: true },
    );
  }

  return (
    <Dialog
      open={!!current}
      onClose={close}
      title={current?.title ?? ''}
      media={<img src="/mascot.webp" alt="" className="mx-auto h-28 w-auto sm:h-32" />}
      className="max-w-lg sm:[&>div]:px-10 sm:[&>div]:pb-10 [&_input:not([type=radio]):not([type=checkbox])]:h-12"
    >
      {/* key resets panel state (e.g. a success screen) when switching views */}
      {current && <current.Panel key={view} />}
    </Dialog>
  );
}

/** `/login`, `/verify-email?token=…` etc. open the matching modal on the home page. */
export function AuthRedirect({ view }: { view: AuthView }) {
  const params = new URLSearchParams(useLocation().search);
  params.set('auth', view);
  return <Navigate to={`/?${params}`} replace />;
}
