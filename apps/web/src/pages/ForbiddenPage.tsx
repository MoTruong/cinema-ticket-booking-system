import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';

/** 403 Forbidden page when authenticated user lacks required role. */
export function Component() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-destructive">403</p>
      <h1 className="text-2xl font-bold">Không có quyền truy cập</h1>
      <p className="text-sm text-muted-foreground">
        Tài khoản của bạn không có quyền truy cập khu vực này.
      </p>
      <Link to="/" className={buttonVariants()}>
        Về trang chủ
      </Link>
    </section>
  );
}
