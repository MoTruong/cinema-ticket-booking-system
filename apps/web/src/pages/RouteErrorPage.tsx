import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { buttonVariants } from '@/components/ui/button';

/** Global fallback ErrorBoundary for React Router 8 Data Router. */
export function RouteErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} — ${error.statusText}`
    : 'Đã xảy ra lỗi không mong muốn.';

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="bg-card max-w-md space-y-4 rounded-xl border p-6 text-center">
        <h1 className="text-xl font-bold">Không thể tải trang</h1>
        <p className="text-muted-foreground text-sm">{message}</p>
        <Link to="/" className={buttonVariants()}>
          Quay về trang chủ
        </Link>
      </div>
    </main>
  );
}
