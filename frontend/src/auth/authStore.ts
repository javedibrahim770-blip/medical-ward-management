import { createContext, useContext } from 'react';
import { ApiError } from '../lib/api';

export type AuthRole = 'admin' | 'staff';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
};

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<void>;
  setupAdmin: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

const TOKEN_KEY = 'kech-ward-token';

export function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be disabled; in-memory auth still works for this session.
  }
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** Converts an API error into a short message for the login form. */
export function authErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403 && error.message === 'Your account is pending admin approval.') {
      return error.message;
    }
    if (error.status === 403 && error.message.includes('outdated password format')) {
      return 'This account uses an outdated password format. Please ask an admin to migrate it or create a new account.';
    }
    if (error.details?.length) {
      const details = error.details.map((d) => d.message).join(' · ');
      return `${error.message}: ${details}`;
    }
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
