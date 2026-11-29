import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, LOGOUT_EVENT, tokens } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(tokens.hasSession());

  // Restore the session on first load. Logged-out visitors skip this entirely.
  useEffect(() => {
    if (!tokens.hasSession()) return;
    let cancelled = false;
    api
      .get("/auth/me/", undefined, { timeout: 20000 })
      .then((me) => {
        if (!me || typeof me !== "object" || !me.username) throw new ApiError("Invalid session", 401);
        if (!cancelled) setUser(me);
      })
      .catch((err) => {
        // Only discard the tokens when the server says they are bad. A cold or
        // unreachable API must not wipe a valid session; we just show the login page.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) tokens.clear();
        if (!cancelled) setUser(null);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // The API client fires this when a token can no longer be refreshed.
  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener(LOGOUT_EVENT, onLogout);
    return () => window.removeEventListener(LOGOUT_EVENT, onLogout);
  }, []);

  const startSession = useCallback((data) => {
    tokens.save(data);
    setUser(data.user);
  }, []);

  const login = useCallback(
    async (username, password) =>
      startSession(await api.post("/auth/login/", { username, password }, { auth: false })),
    [startSession]
  );

  const register = useCallback(
    async (form) => startSession(await api.post("/auth/register/", form, { auth: false })),
    [startSession]
  );

  const logout = useCallback(async () => {
    const refresh = tokens.refresh();
    tokens.clear();
    setUser(null);
    if (refresh) await api.post("/auth/logout/", { refresh }, { auth: false }).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout }),
    [user, loading, login, register, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
