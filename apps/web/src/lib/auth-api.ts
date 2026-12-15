import { apiClient } from './api-client';
import type {
  AccountBooking,
  AuthTokenResponse,
  AuthUser,
  PaginatedResponse,
  RefreshTokenResponse,
} from './auth-types';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}

export interface VerifyEmailPayload {
  token: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
}

export interface UpdateProfilePayload {
  fullName?: string;
  phone?: string | null;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface CancelBookingPayload {
  reason?: string;
}

export const authApi = {
  login: (payload: LoginPayload) =>
    apiClient.post<AuthTokenResponse>('/auth/login', payload, {
      skipAuth: true,
      skipRefresh: true,
    }),

  register: (payload: RegisterPayload) =>
    apiClient.post<{ message?: string; user?: AuthUser }>('/auth/register', payload, {
      skipAuth: true,
      skipRefresh: true,
    }),

  verifyEmail: (payload: VerifyEmailPayload) =>
    apiClient.post<{ message?: string }>('/auth/verify-email', payload, {
      skipAuth: true,
      skipRefresh: true,
    }),

  forgotPassword: (payload: ForgotPasswordPayload) =>
    apiClient.post<{ message?: string }>('/auth/forgot-password', payload, {
      skipAuth: true,
      skipRefresh: true,
    }),

  resetPassword: (payload: ResetPasswordPayload) =>
    apiClient.post<{ message?: string }>('/auth/reset-password', payload, {
      skipAuth: true,
      skipRefresh: true,
    }),

  refresh: () =>
    apiClient.post<RefreshTokenResponse>('/auth/refresh', undefined, {
      skipAuth: true,
      skipRefresh: true,
    }),

  logout: () => apiClient.post<void>('/auth/logout', undefined, { skipRefresh: true }),

  getMe: () => apiClient.get<AuthUser>('/auth/me'),

  updateProfile: (payload: UpdateProfilePayload) => apiClient.patch<AuthUser>('/auth/me', payload),

  changePassword: (payload: ChangePasswordPayload) =>
    apiClient.post<{ message?: string }>('/auth/change-password', payload),

  getMyBookings: async (params?: {
    page?: number;
    limit?: number;
    status?: string;
  }): Promise<PaginatedResponse<AccountBooking>> => {
    const search = new URLSearchParams();
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.status) search.set('status', params.status);
    const qs = search.toString();
    const raw = await apiClient.get<
      PaginatedResponse<AccountBooking> | { data: AccountBooking[]; meta?: PaginatedResponse<AccountBooking>['meta'] }
    >(`/bookings${qs ? `?${qs}` : ''}`);
    if ('items' in raw && Array.isArray(raw.items)) {
      return raw;
    }
    const data = 'data' in raw && Array.isArray(raw.data) ? raw.data : [];
    return {
      items: data,
      meta: raw.meta ?? {
        page: params?.page ?? 1,
        limit: params?.limit ?? (data.length || 10),
        total: data.length,
        totalPages: 1,
      },
    };
  },

  getMyBookingDetail: (bookingCode: string) =>
    apiClient.get<AccountBooking>(`/bookings/${encodeURIComponent(bookingCode)}`),

  cancelMyBooking: (bookingCode: string, payload?: CancelBookingPayload) =>
    apiClient.post<AccountBooking>(
      `/bookings/${encodeURIComponent(bookingCode)}/cancel`,
      payload ?? {},
    ),
};
