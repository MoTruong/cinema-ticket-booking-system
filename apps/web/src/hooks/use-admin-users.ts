import type { CreateAdminUserRequest, UpdateAdminUserRequest } from '@ctbs/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminUsersApi, type AdminUsersListParams } from '@/lib/admin-users-api';

export const ADMIN_USERS_KEYS = {
  all: ['admin', 'users'] as const,
  list: (params: AdminUsersListParams) => ['admin', 'users', params] as const,
  cinemas: ['admin', 'users', 'cinemas'] as const,
};

/** Queries paginated, filtered admin user accounts from GET /api/v1/users. */
export function useAdminUsersQuery(params: AdminUsersListParams) {
  return useQuery({
    queryKey: ADMIN_USERS_KEYS.list(params),
    queryFn: () => adminUsersApi.listUsers(params),
  });
}

/** Queries cinemas used to filter users and assign staff/manager cinema scope. */
export function useAdminUserCinemasQuery() {
  return useQuery({
    queryKey: ADMIN_USERS_KEYS.cinemas,
    queryFn: () => adminUsersApi.listCinemas(),
    staleTime: 5 * 60_000,
  });
}

/** Mutation for POST /api/v1/users with automatic user list invalidation. */
export function useCreateAdminUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAdminUserRequest) => adminUsersApi.createUser(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_KEYS.all });
    },
  });
}

/** Mutation for PATCH /api/v1/users/:userId with automatic user list invalidation. */
export function useUpdateAdminUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: UpdateAdminUserRequest }) =>
      adminUsersApi.updateUser(userId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_KEYS.all });
    },
  });
}
