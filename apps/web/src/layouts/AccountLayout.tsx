import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';

const TABS = [
  { to: 'profile', label: 'Hồ sơ' },
  { to: 'bookings', label: 'Lịch sử vé' },
] as const;

/** Account area: tab row on mobile, side nav from md up. */
export function Component() {
  return (
    <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
      <nav aria-label="Tài khoản" className="flex gap-1 border-b pb-2 md:flex-col md:border-0">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-secondary text-brand-dark font-semibold'
                  : 'text-muted-foreground hover:bg-muted hover:text-brand-dark',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
