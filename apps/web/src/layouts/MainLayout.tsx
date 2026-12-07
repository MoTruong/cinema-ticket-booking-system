import { Film, Menu, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: 'Trang chủ', end: true },
  { to: '/movies', label: 'Phim', end: false },
  { to: '/showtimes', label: 'Lịch chiếu', end: false },
  { to: '/tickets/lookup', label: 'Tra cứu vé', end: false },
] as const;

/** Responsive main storefront layout with sticky header, mobile drawer nav, and footer. */
export function MainLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-background/90 border-border sticky top-0 z-40 border-b backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="flex items-center gap-2.5 text-base font-extrabold tracking-tight"
            >
              <span className="bg-primary text-primary-foreground grid h-8 w-8 place-items-center rounded-lg text-xs font-black">
                CS
              </span>
              <span>CineStar VN</span>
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
                        ? 'bg-secondary text-foreground font-semibold'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className={cn(buttonVariants({ size: 'sm' }), 'hidden md:inline-flex')}
            >
              Đăng nhập
            </Link>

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

      <Sheet open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="CineStar VN">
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
          <Link
            to="/login"
            onClick={() => setMobileNavOpen(false)}
            className={cn(buttonVariants(), 'w-full')}
          >
            Đăng nhập
          </Link>
        </div>
      </Sheet>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>

      <footer className="bg-card border-border border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-col justify-between gap-4 px-4 py-6 text-xs sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="text-muted-foreground flex items-center gap-2">
            <Film className="text-primary h-4 w-4 shrink-0" />
            <span>
              <strong className="text-foreground">CineStar Vietnam</strong> — Nền tảng đặt vé xem
              phim trực tuyến (2D · 3D · IMAX)
            </span>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-4">
            <Link to="/movies" className="hover:text-foreground transition-colors">
              Phim
            </Link>
            <Link to="/showtimes" className="hover:text-foreground transition-colors">
              Lịch chiếu
            </Link>
            <Link
              to="/tickets/lookup"
              className="hover:text-foreground inline-flex items-center gap-1 transition-colors"
            >
              <Ticket className="h-3.5 w-3.5" />
              Tra cứu vé
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
