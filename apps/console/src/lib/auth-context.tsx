"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, clearTokens, getToken, setTokens } from "@/lib/api";
import { usePathname } from "next/navigation";

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  login: async () => undefined,
  logout: async () => undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (/^\/(admin|staff)(\/|$)/.test(path)) return <>{children}</>;
  return <CustomerAuthProvider>{children}</CustomerAuthProvider>;
}

function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((me) => setUser(me))
      .catch(() => clearTokens())
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string) {
    const res = await api.login(email, password);
    setTokens(res.accessToken, res.refreshToken);
    setUser(await api.me());
  }

  async function logout() {
    // Revoke server-side first so a stolen refresh token cannot outlive logout.
    await api.logout().catch(() => undefined);
    clearTokens();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
