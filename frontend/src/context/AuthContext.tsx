import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ReactNode } from "react";
import { authApi } from "../api/api";
import type { UserRole } from "../types";

interface AuthUser {
  id?: string;
  name: string;
  role: UserRole;
  roles?: UserRole[];
  email: string;
  isDemo?: boolean;
  profile?: {
    sport?: string;
    age?: number;
    weight?: number;
    height?: number;
    bodyFatPercent?: number;
    sex?: string;
    activityLevel?: string;
    goalType?: string;
    dietaryPreference?: string;
    allergies?: string[];
    recentIllness?: string;
    recentInjuries?: string;
    medicalNotes?: string;
    goalsSummary?: string;
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string, role: UserRole) => Promise<void>;
  demoLogin: (role: UserRole) => Promise<void>;
  register: (payload: { name: string; email: string; password: string; role: UserRole; sport?: string }) => Promise<void>;
  switchRole: (role: UserRole) => Promise<void>;
  switchingRole: UserRole | null;
  replaceUser: (nextUser: AuthUser) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredToken() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage.getItem("athlytic-token");
}

function readStoredUser() {
  if (typeof window === "undefined") {
    return null;
  }

  const storedUser = window.localStorage.getItem("athlytic-user");

  if (!storedUser) {
    return null;
  }

  try {
    const parsed = JSON.parse(storedUser) as AuthUser;
    // Recover sessions stored before profile responses carried isDemo:
    // reserved demo emails must keep the banner across nav/reload.
    if (parsed.isDemo === undefined && /@athlytic\.demo$/i.test(parsed.email || "")) parsed.isDemo = true;
    return parsed;
  } catch {
    window.localStorage.removeItem("athlytic-user");
    window.localStorage.removeItem("athlytic-token");
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  // Switching state lives here, not in AppShell: navigating to the other
  // workspace lazy-loads its chunk, Suspense unmounts AppShell, and local
  // state would reset mid-switch — the first click looked like a no-op
  // with no loading feedback until the chunk arrived.
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);
  const switchInFlight = useRef<Promise<void> | null>(null);
  // Latest session in refs: a switch click in the first moments after
  // login must not act on a stale closure from the pre-login render.
  const userRef = useRef(user);
  const tokenRef = useRef(token);
  useEffect(() => {
    userRef.current = user;
    tokenRef.current = token;
  }, [token, user]);

  // Commit a fresh session synchronously (storage first, then state) so
  // the dashboard's first render already has the entitled roles and the
  // switch handler is live — no dead first click while React catches up.
  const commitSession = useCallback((nextUser: AuthUser, nextToken: string) => {
    window.localStorage.setItem("athlytic-user", JSON.stringify(nextUser));
    window.localStorage.setItem("athlytic-token", nextToken);
    userRef.current = nextUser;
    tokenRef.current = nextToken;
    flushSync(() => {
      setUser(nextUser);
      setToken(nextToken);
    });
  }, []);

  const login = useCallback(async (email: string, password: string, role: UserRole) => {
    const response = await authApi.login({ email, password, role });
    const nextUser = response.data.user as AuthUser;
    const nextToken = response.data.token as string;

    commitSession(nextUser, nextToken);
  }, [commitSession]);

  const demoLogin = useCallback(async (role: UserRole) => {
    // Re-entering the demo already open needs no reseed POST (which could
    // rate-limit/error); the existing read-only session is still valid.
    if (user?.isDemo && user.role === role && token) {
      try {
        const payload = JSON.parse(window.atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        if (!payload.exp || payload.exp * 1000 > Date.now() + 30000) return;
      } catch { /* fall through to fresh demo entry */ }
    }
    const response = await authApi.demo(role);
    const nextUser = response.data.user as AuthUser;
    const nextToken = response.data.token as string;
    commitSession(nextUser, nextToken);
  }, [commitSession, token, user]);

  const register = useCallback(
    async (payload: { name: string; email: string; password: string; role: UserRole; sport?: string }) => {
      const response = await authApi.register(payload);
      const nextUser = response.data.user as AuthUser;
      const nextToken = response.data.token as string;

      commitSession(nextUser, nextToken);
    },
    [commitSession]
  );

  const switchRole = useCallback((role: UserRole) => {
    if (switchInFlight.current) return switchInFlight.current;
    const run = (async () => {
    const previousUser = userRef.current;
    const previousToken = tokenRef.current;
    // Dual-role accounts are already entitled to both workspaces, so flip
    // the active workspace synchronously: the caller can navigate at once
    // instead of appearing dead while a cold serverless switch-role call
    // (and its token refresh) completes. flushSync commits the role before
    // navigation, so WorkspaceGuard cannot bounce back to the old route.
    const entitled = Boolean(previousUser && (previousUser.roles?.includes(role) || previousUser.role === role));
    // Commit the loading state (and optimistic flip) synchronously so the
    // click paints feedback immediately, before navigation/lazy chunk load.
    flushSync(() => {
      setSwitchingRole(role);
      if (entitled && previousUser && previousUser.role !== role) {
        userRef.current = { ...previousUser, role };
        setUser({ ...previousUser, role });
      }
    });
    if (entitled && previousUser && previousUser.role !== role) {
      window.localStorage.setItem("athlytic-user", JSON.stringify({ ...previousUser, role }));
    }
    try {
      let response;
      try {
        response = await authApi.switchRole(role);
      } catch (error) {
        // Switch-role is idempotent; retry once on a cold-start/transient
        // failure instead of leaving the user on the old workspace.
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status && status < 500) throw error;
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        response = await authApi.switchRole(role);
      }
      const nextUser = response.data.user as AuthUser;
      const nextToken = response.data.token as string;
      userRef.current = nextUser;
      tokenRef.current = nextToken;
      flushSync(() => {
        setUser(nextUser);
        setToken(nextToken);
      });
      window.localStorage.setItem("athlytic-user", JSON.stringify(nextUser));
      window.localStorage.setItem("athlytic-token", nextToken);
    } catch (error) {
      // Revert the optimistic flip; the route guard returns the user to
      // the workspace their session actually holds.
      if (previousUser) {
        userRef.current = previousUser;
        tokenRef.current = previousToken;
        flushSync(() => {
          setUser(previousUser);
          setToken(previousToken);
        });
        window.localStorage.setItem("athlytic-user", JSON.stringify(previousUser));
        if (previousToken) window.localStorage.setItem("athlytic-token", previousToken);
      }
      throw error;
    } finally {
      setSwitchingRole(null);
    }
    })();
    switchInFlight.current = run;
    void run.catch(() => {}).finally(() => {
      if (switchInFlight.current === run) switchInFlight.current = null;
    });
    return run;
  }, []);

  const replaceUser = useCallback((nextUser: AuthUser) => {
    // Never let a partial profile payload strip demo identity (banner loss).
    const merged = nextUser.isDemo === undefined && /@athlytic\.demo$/i.test(nextUser.email || "")
      ? { ...nextUser, isDemo: true }
      : nextUser;
    userRef.current = merged;
    setUser(merged);
    window.localStorage.setItem("athlytic-user", JSON.stringify(merged));
  }, []);

  const logout = useCallback(() => {
    userRef.current = null;
    tokenRef.current = null;
    setUser(null);
    setToken(null);
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith("athlytic-"))
      .forEach((key) => window.localStorage.removeItem(key));
    if (typeof window.caches !== "undefined") {
      void window.caches.keys().then((keys) => Promise.all(
        keys.filter((key) => key.toLowerCase().includes("athlytic")).map((key) => window.caches.delete(key)),
      ));
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      login,
      demoLogin,
      register,
      switchRole,
      switchingRole,
      replaceUser,
      logout,
    }),
    [demoLogin, login, logout, register, replaceUser, switchRole, switchingRole, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
