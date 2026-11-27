import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateUserAccountRequest, ListUserAccountsResponse, ResetUserPasswordRequest, UnlockUserAccountRequest, UpdateOwnProfileRequest, UpdateUserAccountRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { collectAllPages } from '../../shared/api/collect-pages';
import { queryKey } from '../../shared/api/query-keys';
import {
  createUserAccount,
  getMyLoginHistory,
  getMyProfile,
  getUserLoginHistory,
  listUserAccounts,
  resetUserPassword,
  unlockUserAccount,
  updateMyProfile,
  updateUserAccount,
  uploadUserAccountSignature,
} from './user-account.api';
import { STALE_OPTIONS_MS } from '../../shared/api/stale-time';

const USER_ACCOUNT_PAGE_SIZE = 100;
/** Lô tải mỗi lần cuộn ở màn Quản lý tài khoản. */
const USER_ACCOUNT_LIST_BATCH = 50;

/** Gom MỌI trang thành một danh sách — cho các chỗ cần đủ nhân sự để chọn/tra tên (không bị cắt ở 100 tài khoản đầu). */
async function listAllUserAccounts(): Promise<ListUserAccountsResponse> {
  const items = await collectAllPages((cursor) => listUserAccounts({ limit: USER_ACCOUNT_PAGE_SIZE, cursor }));
  return { items, nextCursor: null };
}

/**
 * Danh sách ĐẦY ĐỦ nhân sự (mọi trang) — dùng để chọn người/tra tên ở Nhật ký hoạt động, Ca thu ngân,
 * Đơn nghỉ, Lịch nhân viên. Màn "Quản lý tài khoản" dùng `useUserAccountsInfiniteQuery` (tìm + cuộn tải thêm ở máy chủ).
 */
export function useUserAccountsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'users'),
    queryFn: listAllUserAccounts,
    staleTime: STALE_OPTIONS_MS,
  });
}

/** Màn "Quản lý tài khoản": tìm theo `q` ở máy chủ trên TOÀN BỘ tài khoản, tải từng lô khi cuộn (cùng khuôn danh sách tiếp nhận/thu ngân, docs/DECISIONS.md #251). */
export function useUserAccountsInfiniteQuery(q: string) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'users', 'paged', q),
    queryFn: ({ pageParam }) => listUserAccounts({ limit: USER_ACCOUNT_LIST_BATCH, cursor: pageParam, q: q || undefined }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: STALE_OPTIONS_MS,
  });
}

function useInvalidateUserAccounts() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'users') });
  };
}

export function useCreateUserAccountMutation() {
  const invalidate = useInvalidateUserAccounts();
  return useMutation({
    mutationFn: (body: CreateUserAccountRequest) => createUserAccount(body),
    onSuccess: invalidate,
  });
}

export function useUpdateUserAccountMutation() {
  const invalidate = useInvalidateUserAccounts();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateUserAccountRequest }) => updateUserAccount(id, body),
    onSuccess: invalidate,
  });
}

export function useResetUserPasswordMutation() {
  const invalidate = useInvalidateUserAccounts();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ResetUserPasswordRequest }) => resetUserPassword(id, body),
    onSuccess: invalidate,
  });
}

export function useUnlockUserAccountMutation() {
  const invalidate = useInvalidateUserAccounts();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UnlockUserAccountRequest }) => unlockUserAccount(id, body),
    onSuccess: invalidate,
  });
}

/** Ảnh chữ ký (redesign 3-tab, #082) — cùng mẫu `useUploadPatientPhotoMutation`. */
export function useUploadUserAccountSignatureMutation() {
  const invalidate = useInvalidateUserAccounts();
  return useMutation({
    mutationFn: ({ id, file, version }: { id: string; file: File; version: number }) => uploadUserAccountSignature(id, file, version),
    onSuccess: invalidate,
  });
}

/** Menu avatar "Thông tin tài khoản" (`MyAccountDialog.tsx`) — hồ sơ của chính mình, mọi vai trò dùng được. */
export function useMyProfileQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'users', 'me'),
    queryFn: getMyProfile,
    enabled,
  });
}

export function useUpdateMyProfileMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateOwnProfileRequest) => updateMyProfile(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'users', 'me') });
    },
  });
}

/** Lịch sử đăng nhập của MỘT tài khoản (tab ở Sửa tài khoản): 50 dòng/trang, tải thêm bằng con trỏ; đổi bộ lọc là một truy vấn mới. */
export function useUserLoginHistoryQuery(userId: string, filter: 'all' | 'failed') {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'login-history', userId, filter),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) => getUserLoginHistory(userId, { filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

/** 10 lần đăng nhập gần nhất của chính mình. */
export function useMyLoginHistoryQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'login-history', 'me'), queryFn: getMyLoginHistory });
}
