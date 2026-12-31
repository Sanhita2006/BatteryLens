import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError, type User } from "../lib/api";

/**
 * guest       = nobody signed in (the default; the whole site works).
 * unavailable = no account service answered (e.g. static preview). Treated like a guest everywhere.
 */
type Status = "loading" | "guest" | "user" | "unavailable";

interface AuthValue {
  status: Status;
  user: User | null;
  /** Resolves to "mfa" (with a token to finish with completeMfa) when a second step is needed. */
  login: (email: string, password: string) => Promise<{ mfaToken?: string }>;
  completeMfa: (mfaToken: string, code: string) => Promise<void>;
  /** Resolves to a message when the email must be verified before the first sign-in. */
  register: (name: string, email: string, password: string, confirmPassword: string) => Promise<{ verifyMessage?: string }>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  /** Called when any data request returns 401, e.g. the session expired in another tab. */
  expire: () => void;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUserState] = useState<User | null>(null);

  useEffect(() => {
    let live = true;
    api<{ user: User | null }>("GET", "/auth/me")
      .then((r) => {
        if (!live) return;
        setUserState(r.user);
        setStatus(r.user ? "user" : "guest");
      })
      .catch((e) => {
        if (!live) return;
        setStatus(e instanceof ApiError && e.unreachable ? "unavailable" : "guest");
      });
    return () => {
      live = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ user?: User; mfaRequired?: boolean; mfaToken?: string }>("POST", "/auth/login", { email, password });
    if (r.mfaRequired) return { mfaToken: r.mfaToken };
    setUserState(r.user!);
    setStatus("user");
    return {};
  }, []);
  const completeMfa = useCallback(async (mfaToken: string, code: string) => {
    const r = await api<{ user: User }>("POST", "/auth/mfa", { mfaToken, code });
    setUserState(r.user);
    setStatus("user");
  }, []);
  const register = useCallback(async (name: string, email: string, password: string, confirmPassword: string) => {
    const r = await api<{ user?: User; verificationRequired?: boolean; message?: string }>("POST", "/auth/register", { name, email, password, confirmPassword });
    if (r.verificationRequired) return { verifyMessage: r.message };
    setUserState(r.user!);
    setStatus("user");
    return {};
  }, []);
  const logout = useCallback(async () => {
    try {
      await api("POST", "/auth/logout", {});
    } finally {
      setUserState(null);
      setStatus("guest");
    }
  }, []);
  const setUser = useCallback((u: User) => setUserState(u), []);
  const expire = useCallback(() => {
    setUserState(null);
    setStatus("guest");
  }, []);

  const value = useMemo(() => ({ status, user, login, completeMfa, register, logout, setUser, expire }), [status, user, login, completeMfa, register, logout, setUser, expire]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}
