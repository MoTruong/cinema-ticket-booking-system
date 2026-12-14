import { Link, Outlet } from 'react-router';
import { useAuth } from '@/contexts/auth-context';
import { Button } from '@/components/ui/button';

/** Layout wrapper for Staff, Manager, and Admin operational routes. */
export function Component() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-background px-6 py-3">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link to="/" className="font-semibold text-base">
              Aura Cinema Ops
            </Link>
            {user && (
              <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium uppercase">
                {user.role}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {user && <span className="text-sm text-muted-foreground">{user.fullName}</span>}
            <Button variant="outline" size="sm" onClick={() => void logout()}>
              Đăng xuất
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
