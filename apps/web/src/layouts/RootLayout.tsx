import { Outlet } from 'react-router';

/** Root layout wrapping all Data Router routes. */
export function RootLayout() {
  return (
    <div className="bg-background text-foreground min-h-screen">
      <Outlet />
    </div>
  );
}
