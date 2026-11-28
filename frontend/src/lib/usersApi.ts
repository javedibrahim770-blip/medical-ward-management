import { apiFetch } from './api';
import type { AuthUser } from '../auth/authStore';

export type CreateStaffInput = {
  name: string;
  email: string;
  password: string;
  role?: 'admin' | 'staff';
};

export type StaffUser = AuthUser & {
  active: boolean;
  status: 'active' | 'pending';
  createdAt: string;
};

export type UserListResponse = { users: StaffUser[] };
export type UpdateStatusResponse = {
  user?: StaffUser;
  ok?: true;
  deleted?: true;
};

/** Public self-signup. The account is created as pending staff. */
export function signup(input: CreateStaffInput) {
  return apiFetch<{ user: StaffUser }>('/api/auth/signup', {
    method: 'POST',
    body: input,
  });
}

/** Admin creates an active account directly. */
export function createStaff(token: string, body: CreateStaffInput) {
  return apiFetch<{ user: StaffUser }>('/api/auth/signup', {
    method: 'POST',
    token,
    body,
  });
}

export function listUsers(token: string) {
  return apiFetch<UserListResponse>('/api/users', { token });
}

export function updateUserStatus(
  token: string,
  id: string,
  status: 'active' | 'rejected',
) {
  return apiFetch<UpdateStatusResponse>(
    `/api/users/${encodeURIComponent(id)}/status`,
    { method: 'PATCH', token, body: { status } },
  );
}
