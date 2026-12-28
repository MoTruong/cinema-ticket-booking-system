import { Menu } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useMatches, useNavigate } from 'react-router';
import { AuthModal } from '@/components/auth/AuthModal';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/utils';
import { SiteFooter } from './SiteFooter';

const NAV_ITEMS = [
  { to: '/', label: 'Trang chủ', end: true },
  { to: '/movies', label: 'Phim', end: false },
  { to: '/showtimes', label: 'Lịch chiếu', end: false },
  { to: '/tickets/lookup', label: 'Tra cứu vé', end: false },
] as const;

export interface FullBleedHandle {
  fullBleed?: boolean;
}

/** Responsive main storefront layout with sticky header and mobile drawer nav. */
export function MainLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  // routes with handle { fullBleed: true } (booking flow) draw their own edge-to-edge bars and padding
  const fullBleed = useMatches().some((m) => (m.handle as FullBleedHandle | undefined)?.fullBleed);

  const accountHref =
    user?.role === 'staff'
      ? '/staff'
      : user?.role === 'manager'
        ? '/manager'
        : user?.role === 'admin'
          ? '/admin'
          : '/account/profile';

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-purple-100 bg-[#f8f3fd] bg-[url(/header-bg.webp)] bg-cover bg-center">
        <div className="mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 md:h-20 md:max-w-[90%] md:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="shrink-0">
              <img
                src="/logo.webp"
                alt="Aura Cinema — về trang chủ"
                width={112}
                height={56}
                className="h-12 w-auto md:h-16"
              />
            </Link>

            <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-secondary text-brand-dark font-semibold'
                        : 'text-muted-foreground hover:bg-white/70 hover:text-brand-dark',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {isAuthenticated && user ? (
              <div className="hidden items-center gap-2 md:flex">
                <Link
                  to={accountHref}
                  className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'text-sm')}
                >
                  {user.fullName}
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void logout().then(() => navigate('/'))}
                >
                  Đăng xuất
                </Button>
              </div>
            ) : (
              <Link
                to="?auth=login"
                className={cn(buttonVariants({ size: 'lg' }), 'hidden text-base md:inline-flex')}
              >
                Đăng nhập
              </Link>
            )}

            <Button
              variant="outline"
              size="icon"
              className="md:hidden"
              aria-label="Mở menu điều hướng"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>

      <Sheet open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="Aura Cinema">
        <nav aria-label="Menu di động" className="flex flex-col gap-1.5">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary/15 text-foreground font-semibold'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-4 border-t pt-4">
          {isAuthenticated && user ? (
            <div className="flex flex-col gap-2">
              <Link
                to={accountHref}
                onClick={() => setMobileNavOpen(false)}
                className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}
              >
                {user.fullName}
              </Link>
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setMobileNavOpen(false);
                  void logout().then(() => navigate('/'));
                }}
              >
                Đăng xuất
              </Button>
            </div>
          ) : (
            <Link
              to="?auth=login"
              onClick={() => setMobileNavOpen(false)}
              className={cn(buttonVariants(), 'w-full')}
            >
              Đăng nhập
            </Link>
          )}
        </div>
      </Sheet>

      <main
        className={
          fullBleed
            ? 'flex flex-1 flex-col'
            : 'mx-auto w-full flex-1 px-4 py-6 md:max-w-[90%] md:px-6'
        }
      >
        <Outlet />
      </main>

      <SiteFooter />

      <AuthModal />
    </div>
  );
}
