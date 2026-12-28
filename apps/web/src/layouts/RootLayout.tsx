import { Outlet, ScrollRestoration } from 'react-router';

/** Root layout wrapping all Data Router routes. */
export function RootLayout() {
  return (
    <div className="bg-background text-foreground min-h-screen">
      <Outlet />
      {/* keyed by path: new page starts at the top, but filter/search-param changes keep the scroll */}
      <ScrollRestoration getKey={(location) => location.pathname} />
    </div>
  );
}
