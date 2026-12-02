"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, getStoredToken, setStoredToken } from "@/lib/api";
import type { AuthUser } from "@/lib/types";
import { LoadingState } from "@/components/ui/States";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  signup: (payload: {
    full_name: string;
    email: string;
    password: string;
    organization?: string;
    role?: "researcher" | "judge";
  }) => Promise<AuthUser>;
  signInAsJudge: (displayName?: string) => Promise<{ user: AuthUser; seededSampleId?: string | null }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const tok = getStoredToken();
    if (!tok) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.auth.me();
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.auth.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const signup = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      password: string;
      organization?: string;
      role?: "researcher" | "judge";
    }) => {
      const res = await api.auth.signup(payload);
      setStoredToken(res.token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const signInAsJudge = useCallback(async (displayName?: string) => {
    const res = await api.auth.judgeSignIn(displayName);
    setStoredToken(res.token);
    setUser(res.user);
    return { user: res.user, seededSampleId: res.seeded_sample_id };
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore network failures when clearing local token
    } finally {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, signup, signInAsJudge, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}

export function AuthGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      const target = pathname ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${target}`);
    }
  }, [loading, user, pathname, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F6] p-6">
        <div className="w-full max-w-sm">
          <LoadingState label="Verifying local workspace session…" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
