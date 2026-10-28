import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PublicUser } from '@ciesa/contracts';
import { clearAuthToken, getCurrentUser, login as loginRequest, readAuthToken, register as registerRequest, saveAuthToken } from './api';

type AuthContextValue = {
  user: PublicUser | null;
  token: string | null;
  isLoading: boolean;
  error: string | null;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  logout(): void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => readAuthToken());
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function expireSession() { clearAuthToken(); setToken(null); setUser(null); }

  useEffect(() => {
    let active = true;
    if (!token) { setIsLoading(false); return () => { active = false; }; }
    setIsLoading(true);
    getCurrentUser(token, expireSession).then(({ user: currentUser }) => {
      if (active) setUser(currentUser);
    }).catch(() => {
      if (active) expireSession();
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, [token]);

  async function login(email: string, password: string) {
    setError(null); const response = await loginRequest(email, password);
    saveAuthToken(response.token); setToken(response.token); setUser(response.user);
  }

  async function register(name: string, email: string, password: string) {
    setError(null); const response = await registerRequest(name, email, password);
    saveAuthToken(response.token); setToken(response.token); setUser(response.user);
  }

  function logout() { expireSession(); setError(null); }

  return <AuthContext.Provider value={{ user, token, isLoading, error, login, register, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}