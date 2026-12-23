import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import type {
  AuthUserResponse,
  LoginRequest,
  ProfileUpdateRequest,
  RegisterRequest
} from "@twiggy-genie/shared";
import { api, ApiClientError } from "../lib/api";

interface AuthContextValue {
  auth: AuthUserResponse | null;
  loading: boolean;
  login: (payload: LoginRequest) => Promise<AuthUserResponse>;
  register: (payload: RegisterRequest) => Promise<AuthUserResponse>;
  updateProfile: (payload: ProfileUpdateRequest) => Promise<AuthUserResponse>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthUserResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await api.me();
      setAuth(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setAuth(null);
      } else {
        setAuth(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (payload: LoginRequest) => {
    const data = await api.login(payload);
    setAuth(data);
    return data;
  }, []);

  const register = useCallback(async (payload: RegisterRequest) => {
    const data = await api.register(payload);
    setAuth(data);
    return data;
  }, []);

  const updateProfile = useCallback(async (payload: ProfileUpdateRequest) => {
    const data = await api.updateProfile(payload);
    setAuth(data);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setAuth(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      auth,
      loading,
      login,
      register,
      updateProfile,
      logout,
      refreshAuth
    }),
    [auth, loading, login, register, updateProfile, logout, refreshAuth]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
