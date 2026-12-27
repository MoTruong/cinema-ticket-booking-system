import type {
  AdminUser,
  AdminUserSortField,
  AuthenticatedRole,
  Cinema,
  CreateAdminUserRequest,
  PaginatedAdminUsersResponse,
  PaginatedCinemasResponse,
  SortOrder,
  UpdateAdminUserRequest,
} from '@ctbs/shared';
import { readTableQuery, type StatusTone } from '@/components/admin/AdminTable';
import { type FieldErrors } from '@/components/ui/form-field';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { getApiErrorMessage } from '@/lib/form-errors';

export interface AdminUsersListParams {
  q?: string;
  role?: AuthenticatedRole;
  cinemaId?: string;
  isActive?: 'true' | 'false';
  page: number;
  pageSize: number;
  sortBy?: AdminUserSortField;
  sortOrder?: SortOrder;
}

export interface CreateUserFormValues {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  role: AuthenticatedRole;
  cinemaId: string;
  isEmailVerified: boolean;
}

export interface EditUserFormValues {
  fullName: string;
  phone: string;
  role: AuthenticatedRole;
  cinemaId: string;
  isEmailVerified: boolean;
}

export type AdminUserFormField = 'fullName' | 'email' | 'password' | 'phone' | 'role' | 'cinemaId';

export const AUTHENTICATED_ROLE_VALUES = ['admin', 'manager', 'staff', 'customer'] as const;

export const USER_ROLE_META: Record<AuthenticatedRole, { label: string; tone: StatusTone }> = {
  admin: { label: 'Quản trị viên', tone: 'purple' },
  manager: { label: 'Quản lý rạp', tone: 'amber' },
  staff: { label: 'Nhân viên rạp', tone: 'green' },
  customer: { label: 'Khách hàng', tone: 'gray' },
};

export const USER_ROLE_OPTIONS: { label: string; value: AuthenticatedRole }[] =
  AUTHENTICATED_ROLE_VALUES.map((role) => ({
    value: role,
    label: USER_ROLE_META[role].label,
  }));

export const USER_STATUS_OPTIONS: { label: string; value: 'true' | 'false' }[] = [
  { label: 'Hoạt động', value: 'true' },
  { label: 'Đã khóa', value: 'false' },
];

export const MISSING_CINEMA_ERROR_MESSAGE =
  'Vui lòng chọn cụm rạp cho vai trò nhân viên hoặc quản lý.';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+0-9\s-]{8,20}$/;

const VALIDATION_ERROR_ALLOWED_FIELDS: readonly AdminUserFormField[] = [
  'fullName',
  'email',
  'password',
  'phone',
  'role',
  'cinemaId',
];

/** Returns whether a role requires a non-null cinema assignment. */
export function requiresCinemaScope(role: AuthenticatedRole): boolean {
  return role === 'staff' || role === 'manager';
}

/** Validates UUID formatting before forwarding URL filter parameters to the API. */
export function isUuidString(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

/** Parses URL query parameters used by UsersPage into a typed API list query object. */
export function parseAdminUserSearchParams(params: URLSearchParams): AdminUsersListParams {
  const { q, page, pageSize } = readTableQuery(params);
  const trimmedQ = q.trim();
  const rawRole = params.get('role');
  const role = (AUTHENTICATED_ROLE_VALUES as readonly string[]).includes(rawRole ?? '')
    ? (rawRole as AuthenticatedRole)
    : undefined;
  const rawCinemaId = params.get('cinemaId')?.trim() ?? '';
  const cinemaId = isUuidString(rawCinemaId) ? rawCinemaId : undefined;
  const rawIsActive = params.get('isActive');
  const isActive = rawIsActive === 'true' || rawIsActive === 'false' ? rawIsActive : undefined;

  return {
    ...(trimmedQ ? { q: trimmedQ } : {}),
    ...(role ? { role } : {}),
    ...(cinemaId ? { cinemaId } : {}),
    ...(isActive ? { isActive } : {}),
    page,
    pageSize,
  };
}

/** Serializes typed admin user filter & pagination options into URLSearchParams. */
export function buildAdminUsersQueryString(params: AdminUsersListParams): string {
  const search = new URLSearchParams();
  search.set('page', String(params.page));
  search.set('pageSize', String(params.pageSize));
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.role) search.set('role', params.role);
  if (params.cinemaId) search.set('cinemaId', params.cinemaId);
  if (params.isActive) search.set('isActive', params.isActive);
  if (params.sortBy) search.set('sortBy', params.sortBy);
  if (params.sortOrder) search.set('sortOrder', params.sortOrder);
  return search.toString();
}

/** Trims an optional phone string and normalizes blank input to null. */
export function normalizePhoneInput(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validateSharedUserFields(
  values: Pick<EditUserFormValues, 'fullName' | 'phone' | 'role' | 'cinemaId'>,
): FieldErrors<EditUserFormValues> {
  const errors: FieldErrors<EditUserFormValues> = {};
  const fullName = values.fullName.trim();
  if (!fullName) {
    errors.fullName = 'Vui lòng nhập họ và tên.';
  } else if (fullName.length > 150) {
    errors.fullName = 'Họ và tên tối đa 150 ký tự.';
  }

  const phone = values.phone.trim();
  if (phone && !PHONE_REGEX.test(phone)) {
    errors.phone = 'Số điện thoại phải từ 8 đến 20 ký tự hợp lệ.';
  }

  if (requiresCinemaScope(values.role) && !values.cinemaId.trim()) {
    errors.cinemaId = MISSING_CINEMA_ERROR_MESSAGE;
  }

  return errors;
}

/** Validates the Create User dialog inputs in Vietnamese before calling POST /users. */
export function validateCreateAdminUserForm(
  values: CreateUserFormValues,
): FieldErrors<CreateUserFormValues> {
  const errors: FieldErrors<CreateUserFormValues> = validateSharedUserFields(values);
  const email = values.email.trim();
  if (!email || email.length > 255 || !EMAIL_REGEX.test(email)) {
    errors.email = 'Vui lòng nhập email hợp lệ.';
  }

  if (values.password.length < 8 || values.password.length > 128) {
    errors.password = 'Mật khẩu phải có từ 8 đến 128 ký tự.';
  }

  return errors;
}

/** Validates the Edit User dialog inputs in Vietnamese before calling PATCH /users/:id. */
export function validateEditAdminUserForm(
  values: EditUserFormValues,
): FieldErrors<EditUserFormValues> {
  return validateSharedUserFields(values);
}

/** Maps validated create-form values onto a CreateAdminUserRequest payload. */
export function buildCreateAdminUserPayload(values: CreateUserFormValues): CreateAdminUserRequest {
  const cinemaId = requiresCinemaScope(values.role) ? values.cinemaId.trim() : null;
  return {
    fullName: values.fullName.trim(),
    email: values.email.trim().toLowerCase(),
    password: values.password,
    phone: normalizePhoneInput(values.phone),
    role: values.role,
    cinemaId,
    isActive: true,
    isEmailVerified: values.isEmailVerified,
  };
}

/**
 * Computes a minimal UpdateAdminUserRequest diff against existing user data.
 * Returns null if no fields actually changed.
 */
export function buildUpdateAdminUserPayload(
  existing: AdminUser,
  values: EditUserFormValues,
): UpdateAdminUserRequest | null {
  const payload: UpdateAdminUserRequest = {};

  const trimmedName = values.fullName.trim();
  if (trimmedName !== existing.fullName) {
    payload.fullName = trimmedName;
  }

  const nextPhone = normalizePhoneInput(values.phone);
  if (nextPhone !== existing.phone) {
    payload.phone = nextPhone;
  }

  const roleChanged = values.role !== existing.role;
  if (roleChanged) {
    payload.role = values.role;
  }

  const nextCinemaId = requiresCinemaScope(values.role) ? values.cinemaId.trim() : null;
  if (nextCinemaId !== existing.cinemaId || (roleChanged && requiresCinemaScope(values.role))) {
    payload.cinemaId = nextCinemaId;
  }

  if (values.isEmailVerified !== existing.isEmailVerified) {
    payload.isEmailVerified = values.isEmailVerified;
  }

  return Object.keys(payload).length > 0 ? payload : null;
}

function formatCinemaScopeLabel(
  role: AuthenticatedRole,
  cinemaId: string | null,
  explicitCinemaName: string | null | undefined,
  cinemaNameMap: ReadonlyMap<string, string>,
): string {
  if (cinemaId) {
    return explicitCinemaName ?? cinemaNameMap.get(cinemaId) ?? cinemaId;
  }
  if (role === 'admin') return 'Toàn chuỗi';
  if (role === 'customer') return 'Không gắn cụm rạp';
  return 'Chưa gán cụm rạp';
}

/**
 * Summarizes privileged changes (role or cinema reassignment) for confirmation dialogs.
 * Returns an empty list when neither role nor cinema assignment changes.
 */
export function describePrivilegedUserChanges(
  existing: AdminUser,
  payload: UpdateAdminUserRequest,
  cinemaNameMap: ReadonlyMap<string, string>,
): string[] {
  const changes: string[] = [];
  const nextRole = payload.role ?? existing.role;

  if (payload.role !== undefined && payload.role !== existing.role) {
    changes.push(
      `Vai trò: ${USER_ROLE_META[existing.role].label} → ${USER_ROLE_META[payload.role].label}`,
    );
  }

  const nextCinemaId = payload.cinemaId !== undefined ? payload.cinemaId : existing.cinemaId;
  if (nextCinemaId !== existing.cinemaId) {
    const oldCinema = formatCinemaScopeLabel(
      existing.role,
      existing.cinemaId,
      existing.cinemaName,
      cinemaNameMap,
    );
    const newCinema = formatCinemaScopeLabel(nextRole, nextCinemaId, null, cinemaNameMap);
    changes.push(`Cụm rạp: ${oldCinema} → ${newCinema}`);
  }

  return changes;
}

function extractValidationDetails(details: unknown): Partial<Record<AdminUserFormField, string>> {
  const fieldErrors: Partial<Record<AdminUserFormField, string>> = {};
  const allowed = new Set<string>(VALIDATION_ERROR_ALLOWED_FIELDS);

  const assign = (field: string | undefined, message: string | undefined) => {
    if (!field || !message || !allowed.has(field) || fieldErrors[field as AdminUserFormField]) {
      return;
    }
    if (
      field === 'cinemaId' &&
      (message.includes('staff/manager') || message.includes('cinemaId is required'))
    ) {
      fieldErrors.cinemaId = MISSING_CINEMA_ERROR_MESSAGE;
      return;
    }
    fieldErrors[field as AdminUserFormField] = message;
  };

  if (Array.isArray(details)) {
    for (const item of details as Array<{
      path?: string | string[];
      field?: string;
      message?: string;
    }>) {
      const rawField =
        item.field ??
        (Array.isArray(item.path)
          ? item.path[0]
          : typeof item.path === 'string'
            ? item.path
            : undefined);
      assign(rawField, item.message);
    }
  } else if (details && typeof details === 'object') {
    const record = details as Record<string, unknown>;
    const source =
      record.fieldErrors && typeof record.fieldErrors === 'object'
        ? (record.fieldErrors as Record<string, unknown>)
        : record;
    for (const [key, val] of Object.entries(source)) {
      const first = Array.isArray(val) ? val[0] : val;
      if (typeof first === 'string') assign(key, first);
    }
  }

  return fieldErrors;
}

/** Maps API errors from /api/v1/users endpoints to localized Vietnamese field & banner errors. */
export function mapAdminUserError(err: unknown): {
  formError: string;
  fieldErrors: Partial<Record<AdminUserFormField, string>>;
} {
  if (!(err instanceof ApiClientError)) {
    return { formError: getApiErrorMessage(err), fieldErrors: {} };
  }

  switch (err.code) {
    case 'EMAIL_ALREADY_EXISTS': {
      const msg = 'Email này đã được đăng ký trong hệ thống.';
      return { formError: msg, fieldErrors: { email: msg } };
    }
    case 'CINEMA_NOT_FOUND': {
      const msg = 'Cụm rạp đã chọn không tồn tại.';
      return { formError: msg, fieldErrors: { cinemaId: msg } };
    }
    case 'ADMIN_SELF_LOCK_FORBIDDEN':
      return {
        formError: 'Bạn không thể tự khóa tài khoản quản trị đang đăng nhập.',
        fieldErrors: {},
      };
    case 'ADMIN_SELF_DEMOTE_FORBIDDEN': {
      const msg = 'Bạn không thể tự đổi vai trò tài khoản quản trị đang đăng nhập.';
      return { formError: msg, fieldErrors: { role: msg } };
    }
    case 'USER_NOT_FOUND':
      return { formError: 'Không tìm thấy tài khoản người dùng.', fieldErrors: {} };
    case 'FORBIDDEN':
      return { formError: 'Bạn không có quyền quản lý tài khoản người dùng.', fieldErrors: {} };
    case 'VALIDATION_ERROR': {
      const fieldErrors = extractValidationDetails(err.details);
      return {
        formError:
          fieldErrors.cinemaId ??
          'Dữ liệu không hợp lệ. Vui lòng kiểm tra lại các trường đánh dấu.',
        fieldErrors,
      };
    }
    default:
      return {
        formError: err.message || 'Đã xảy ra lỗi, vui lòng thử lại.',
        fieldErrors: {},
      };
  }
}

export const adminUsersApi = {
  listUsers: (params: AdminUsersListParams): Promise<PaginatedAdminUsersResponse> => {
    const qs = buildAdminUsersQueryString(params);
    return apiClient.get<PaginatedAdminUsersResponse>(qs ? `/users?${qs}` : '/users');
  },

  listCinemas: async (): Promise<Cinema[]> => {
    const raw = await apiClient.get<PaginatedCinemasResponse | Cinema[]>(
      '/cinemas?page=1&pageSize=100',
    );
    return Array.isArray(raw) ? raw : (raw.data ?? []);
  },

  createUser: (payload: CreateAdminUserRequest): Promise<AdminUser> =>
    apiClient.post<AdminUser>('/users', payload),

  updateUser: (userId: string, payload: UpdateAdminUserRequest): Promise<AdminUser> =>
    apiClient.patch<AdminUser>(`/users/${encodeURIComponent(userId)}`, payload),
};
