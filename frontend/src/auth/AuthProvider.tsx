import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch } from '../lib/api';
import {
  AuthContext,
  readStoredToken,
  storeToken,
  type AuthContextValue,
  type AuthStatus,
  type AuthUser,
} from './authStore';

export function AuthProvider({ children }: { children: ReactNode }) {
  // Read the token once, during render, so the effect never sets state
  // synchronously just to represent "no saved session".
  const initialToken = useMemo(() => readStoredToken(), []);
  const [token, setToken] = useState<string | null>(initialToken);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>(
    initialToken ? 'loading' : 'unauthenticated',
  );

  // Verify a saved token on first load.
  useEffect(() => {
    const saved = initialToken;
    if (!saved) return;

    let cancelled = false;

    apiFetch<{ user: AuthUser }>('/api/auth/me', { token: saved })
      .then((result) => {
        if (cancelled) return;
        setUser(result.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        storeToken(null);
        setToken(null);
        setUser(null);
        setStatus('unauthenticated');
      });

    return () => {
      cancelled = true;
    };
  }, [initialToken]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiFetch<{ token: string; user: AuthUser }>(
      '/api/auth/login',
      { method: 'POST', body: { email, password } },
    );

    storeToken(result.token);
    setToken(result.token);
    setUser(result.user);
    setStatus('authenticated');
  }, []);

  const setupAdmin = useCallback(
    async (name: string, email: string, password: string) => {
      // The first account becomes admin. Signup does not return a token,
      // so we immediately log in with the credentials just created.
      await apiFetch<{ user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        body: { name, email, password },
      });
      await login(email, password);
    },
    [login],
  );

  const logout = useCallback(() => {
    storeToken(null);
    setToken(null);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, token, status, login, setupAdmin, logout }),
    [user, token, status, login, setupAdmin, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
