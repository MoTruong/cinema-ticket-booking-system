import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOpsContext } from '@/hooks/use-ops';
import { cn } from '@/lib/utils';
import { getDefaultHomeByRole } from '@/routes/loaders';

/** Layout wrapper for Staff, Manager, and Admin operational routes. */
export function Component() {
  const { user, role, scope, navGroups, logout } = useOpsContext();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const opsHome = getDefaultHomeByRole(role);

  const navContent = (
    <nav aria-label="Điều hướng vận hành" className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.section} className="space-y-1.5">
          <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {group.title}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'block rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-secondary text-brand-dark font-semibold'
                        : 'text-muted-foreground hover:bg-muted hover:text-brand-dark',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="md:hidden"
              aria-label={mobileMenuOpen ? 'Đóng menu vận hành' : 'Mở menu vận hành'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
            <Link to={opsHome} className="text-base font-semibold">
              Aura Cinema Ops
            </Link>
            {user && (
              <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium uppercase">
                {user.role}
              </span>
            )}
            <span
              data-testid="ops-scope-badge"
              className={cn(
                'hidden rounded-full px-2.5 py-0.5 text-xs font-medium sm:inline-flex',
                scope.kind === 'chain'
                  ? 'bg-primary/10 text-primary'
                  : 'bg-secondary text-secondary-foreground',
              )}
            >
              {scope.label}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline"
            >
              Trang khách
            </Link>
            {user && (
              <span className="hidden text-sm text-muted-foreground md:inline">
                {user.fullName}
              </span>
            )}
            <Button variant="outline" size="sm" onClick={() => void logout()}>
              Đăng xuất
            </Button>
          </div>
        </div>
        {mobileMenuOpen && (
          <div className="mt-3 border-t pt-3 md:hidden">
            <p className="mb-3 px-3 text-xs font-medium text-muted-foreground">{scope.label}</p>
            {navContent}
          </div>
        )}
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 md:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="hidden border-r pr-4 md:block">{navContent}</aside>
        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
