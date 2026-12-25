import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth-context';
import { apiClient } from '@/lib/api-client';
import type { AuthenticatedRole } from '@/lib/auth-types';

export type OpsSection = 'staff' | 'manager' | 'admin';

export interface OpsNavItem {
  to: string;
  label: string;
  section: OpsSection;
}

export interface OpsNavGroup {
  section: OpsSection;
  title: string;
  items: OpsNavItem[];
}

export interface OpsScope {
  kind: 'chain' | 'cinema';
  cinemaId: string | null;
  label: string;
}

interface CinemaListItem {
  id: string;
  name: string;
}

const STAFF_NAV_ITEMS: readonly OpsNavItem[] = [
  { to: '/staff/check-in', label: 'Soát vé QR', section: 'staff' },
  { to: '/staff/showtimes', label: 'Suất chiếu tại rạp', section: 'staff' },
];

const MANAGER_NAV_ITEMS: readonly OpsNavItem[] = [
  { to: '/manager/showtimes', label: 'Quản lý suất chiếu', section: 'manager' },
  { to: '/manager/bookings', label: 'Quản lý đặt chỗ', section: 'manager' },
  { to: '/manager/reports', label: 'Báo cáo cụm rạp', section: 'manager' },
];

const ADMIN_NAV_ITEMS: readonly OpsNavItem[] = [
  { to: '/admin/dashboard', label: 'Tổng quan chuỗi rạp', section: 'admin' },
  { to: '/admin/cinemas', label: 'Cụm rạp & Phòng', section: 'admin' },
  { to: '/admin/genres', label: 'Thể loại phim', section: 'admin' },
  { to: '/admin/movies', label: 'Quản lý phim', section: 'admin' },
  { to: '/admin/pricing', label: 'Bảng giá vé', section: 'admin' },
  { to: '/admin/combos', label: 'Combo bắp nước', section: 'admin' },
  { to: '/admin/showtimes', label: 'Suất chiếu hệ thống', section: 'admin' },
  { to: '/admin/bookings', label: 'Đặt chỗ hệ thống', section: 'admin' },
  { to: '/admin/users', label: 'Người dùng & Phân quyền', section: 'admin' },
];

/** Returns whether an authenticated role is allowed to access an operational section. */
export function canAccessOpsSection(role: AuthenticatedRole, section: OpsSection): boolean {
  if (role === 'admin') return true;
  if (role === 'manager') return section === 'manager' || section === 'staff';
  if (role === 'staff') return section === 'staff';
  return false;
}

/** Returns grouped navigation items visible to the given role. */
export function getOpsNavGroups(role: AuthenticatedRole): OpsNavGroup[] {
  const groups: OpsNavGroup[] = [];

  if (canAccessOpsSection(role, 'admin')) {
    groups.push({
      section: 'admin',
      title: 'Quản trị toàn chuỗi',
      items: [...ADMIN_NAV_ITEMS],
    });
  }

  if (canAccessOpsSection(role, 'manager')) {
    groups.push({
      section: 'manager',
      title: 'Quản lý cụm rạp',
      items: [...MANAGER_NAV_ITEMS],
    });
  }

  if (canAccessOpsSection(role, 'staff')) {
    groups.push({
      section: 'staff',
      title: 'Soát vé & Vận hành',
      items: [...STAFF_NAV_ITEMS],
    });
  }

  return groups;
}

/** Derives chain-wide vs single-cinema scope from the authenticated user. */
export function getOpsScope(
  role: AuthenticatedRole,
  cinemaId: string | null,
  cinemaName?: string | null,
): OpsScope {
  if (role === 'admin') {
    return {
      kind: 'chain',
      cinemaId: null,
      label: 'Phạm vi: Toàn chuỗi rạp',
    };
  }

  if (!cinemaId) {
    return {
      kind: 'cinema',
      cinemaId: null,
      label: 'Phạm vi: Chưa gán cụm rạp',
    };
  }

  return {
    kind: 'cinema',
    cinemaId,
    label: cinemaName ? `Cụm rạp: ${cinemaName}` : `Cụm rạp: ${cinemaId.slice(0, 8)}`,
  };
}

/** Shared hook for OpsLayout and operational pages to read role, scope, and navigation. */
export function useOpsContext() {
  const { user, logout } = useAuth();
  const role: AuthenticatedRole = user?.role ?? 'customer';
  const cinemaId = user?.cinemaId ?? null;

  const { data: cinemas } = useQuery({
    queryKey: ['ops', 'cinemas'],
    queryFn: () => apiClient.get<CinemaListItem[] | { data?: CinemaListItem[] }>('/cinemas'),
    enabled: Boolean(user && role !== 'admin' && cinemaId),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const cinemaList = Array.isArray(cinemas) ? cinemas : (cinemas?.data ?? []);
  const cinemaName = cinemaId ? (cinemaList.find((c) => c.id === cinemaId)?.name ?? null) : null;

  return {
    user,
    role,
    scope: getOpsScope(role, cinemaId, cinemaName),
    navGroups: getOpsNavGroups(role),
    logout,
  };
}
