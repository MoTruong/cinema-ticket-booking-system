import { z } from 'zod';

export type UserRole = 'guest' | 'customer' | 'staff' | 'manager' | 'admin';
export type AuthenticatedRole = Exclude<UserRole, 'guest'>;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AuthenticatedRole;
  cinemaId: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  user: AuthUser;
}

export interface RefreshTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
}

export interface AccountBookingSeat {
  id: string;
  seatId: string;
  seatCode?: string;
  rowLabel?: string;
  seatNumber?: number;
  seatType: 'standard' | 'vip' | 'couple';
  unitPriceVnd?: number;
  priceVnd?: number;
  ticketQrCode?: string | null;
}

export interface AccountBookingConcession {
  id: string;
  concessionItemId: string;
  itemName?: string;
  name?: string;
  quantity: number;
  unitPriceVnd: number;
  lineTotalVnd?: number;
  totalPriceVnd?: number;
}

export interface BookingShowtimeSummary {
  id: string;
  movieId: string;
  movieTitle: string;
  cinemaId?: string;
  cinemaName: string;
  screenId?: string;
  screenName: string;
  format: string;
  startsAt: string;
  endsAt?: string;
}

export interface AccountBooking {
  id: string;
  bookingCode: string;
  showtimeId: string;
  cinemaId?: string;
  userId: string | null;
  status: 'pending_payment' | 'confirmed' | 'cancelled' | 'expired' | 'refunded' | 'checked_in';
  seatsTotalVnd?: number;
  concessionsTotalVnd?: number;
  totalAmountVnd: number;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  qrToken?: string | null;
  checkedInAt?: string | null;
  confirmedAt?: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  seats?: AccountBookingSeat[];
  concessions?: AccountBookingConcession[];
  showtime?: BookingShowtimeSummary;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const PHONE_REGEX = /^(0|\+84)[0-9]{8,10}$/;

export const loginFormSchema = z.object({
  email: z.string().trim().email('Email không đúng định dạng'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128, 'Mật khẩu tối đa 128 ký tự'),
});

export const registerFormSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập họ và tên')
      .max(150, 'Họ tên tối đa 150 ký tự'),
    email: z.string().trim().email('Email không đúng định dạng'),
    phone: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || PHONE_REGEX.test(val), {
        message: 'Số điện thoại Việt Nam không hợp lệ (VD: 0912345678)',
      }),
    password: z
      .string()
      .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

export const forgotPasswordFormSchema = z.object({
  email: z.string().trim().email('Email không đúng định dạng'),
});

export const resetPasswordFormSchema = z
  .object({
    token: z.string().trim().min(16, 'Token đặt lại mật khẩu không hợp lệ').max(256),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    confirmNewPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

export const updateProfileFormSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ và tên').max(150, 'Họ tên tối đa 150 ký tự'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || PHONE_REGEX.test(val), {
      message: 'Số điện thoại Việt Nam không hợp lệ (VD: 0912345678)',
    }),
});

export const changePasswordFormSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    confirmNewPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

export type LoginFormValues = z.infer<typeof loginFormSchema>;
export type RegisterFormValues = z.infer<typeof registerFormSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;
export type UpdateProfileFormValues = z.infer<typeof updateProfileFormSchema>;
export type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;
