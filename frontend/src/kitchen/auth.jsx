import { clearForeignShopping } from "./offlineShopping.js";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth as useClerkAuth, useClerk } from "@clerk/react";
import { apiRequest, getToken, hasLegacyToken, registerClerkTokenGetter, setToken } from "./api.js";

const AuthContext = createContext(null);


export function isUserAuthenticated(user) {
  return Boolean(user);
}

export function AuthProvider({ children, clerk = null }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [onboardingRequired, setOnboardingRequired] = useState(false);
  const [lastAuthError, setLastAuthError] = useState(null);
  const localFetchInFlightRef = useRef(null);

  const cancelBootstrap = useCallback(() => {
    localFetchInFlightRef.current?.controller.abort();
    localFetchInFlightRef.current = null;
  }, []);
  useEffect(() => cancelBootstrap, [cancelBootstrap]);

  const fetchMe = useCallback(async ({ authMode = "auto" } = {}) => {
    const inFlightKey = authMode === "clerk" ? "clerk/" + clerk?.sessionId : authMode;
    const existingLocalRequest = localFetchInFlightRef.current;
    if (existingLocalRequest?.key === inFlightKey) {
      if (authMode === "clerk" && import.meta.env.DEV) {
        console.info("[clerk][dev] Reusing local in-flight Clerk /me bootstrap");
      }
      return existingLocalRequest.promise;
    }

    cancelBootstrap();
    const controller = new AbortController();
    const { signal } = controller;
    const runFetch = async () => {
      try {
        setLoading(true);
        if (authMode === "clerk" && import.meta.env.DEV) {
          console.info("[clerk][dev] Starting Clerk /me bootstrap");
        }
        const readSession = () => apiRequest("/api/kitchen/auth/me", { authMode, signal });
        const data = await readSession().catch(async error => {
          // A device may signal "online" slightly before its network is ready.
          if (signal.aborted || !navigator.onLine || !(error.body?.code === "NETWORK_ERROR" ||
              error.body?.code === "INVALID_RESPONSE" || [502,503,504].includes(error.status))) throw error;
          await new Promise(resolve => setTimeout(resolve, 750));
          if (signal.aborted) throw error;
          return readSession();
        });
        if (signal.aborted) return null;
        if (authMode === "clerk") {
          setToken(null);
        }
        setUser(data.user);
        setOnboardingRequired(Boolean(data.user?.onboardingRequired));
        setLastAuthError(null);
        if (authMode === "clerk" && import.meta.env.DEV) {
          console.info("[clerk][dev] Clerk /me bootstrap resolved", {
            userId: data.user?.id,
            onboardingRequired: Boolean(data.user?.onboardingRequired)
          });
        }
        return data.user;
      } catch (error) {
        if (signal.aborted) return null;
        const errorCode = error?.body?.code || "AUTH_ERROR";
        const nextAuthError = {
          message: error?.message || "No se pudo validar la sesión.",
          status: error?.status || 0,
          code: errorCode,
          body: error?.body || {}
        };
        if (authMode === "clerk" && (error?.status === 428 || error?.body?.onboardingRequired)) {
          setUser(null);
          setOnboardingRequired(true);
          setLastAuthError(nextAuthError);
          setLoading(false);
          if (import.meta.env.DEV) {
            console.info("[clerk][dev] Clerk /me bootstrap requires onboarding", nextAuthError);
          }
          return { onboardingRequired: true, authProvider: "clerk", error: nextAuthError };
        }
        if (authMode === "clerk" && (error?.status === 503 || errorCode === "CLERK_API_UNAVAILABLE")) {
          setUser(null);
          setOnboardingRequired(false);
          setLastAuthError({ ...nextAuthError, code: "CLERK_API_UNAVAILABLE" });
          setLoading(false);
          if (import.meta.env.DEV) {
            console.warn("[clerk][dev] Clerk API unavailable — /me returned 503", nextAuthError);
          }
          return { authProvider: "clerk", clerkApiUnavailable: true, error: nextAuthError };
        }
        if (authMode === "clerk" && import.meta.env.DEV) {
          console.warn("[clerk][dev] No se pudo resolver /me con token de Clerk", {
            message: error?.message,
            status: error?.status,
            body: error?.body
          });
        }
        setUser(null);
        setOnboardingRequired(false);
        setLastAuthError(nextAuthError);
        if (authMode !== "clerk" && error.status === 401) {
          setToken(null);
        }
        return authMode === "clerk" ? { authProvider: "clerk", error: nextAuthError } : null;
      } finally {
        if (!signal.aborted) {
          setLoading(false);
          localFetchInFlightRef.current = null;
        }
      }
    };
    const promise = runFetch();
    localFetchInFlightRef.current = { key: inFlightKey, promise, controller };
    return promise;
  }, [cancelBootstrap, clerk?.sessionId]);

  useEffect(() => {
    if (!clerk) {
      registerClerkTokenGetter(null, { isLoaded: false, isSignedIn: false });
      return undefined;
    }

    registerClerkTokenGetter(async () => {
      if (!clerk.isLoaded || !clerk.isSignedIn) return null;
      return clerk.getToken();
    }, {
      isLoaded: clerk.isLoaded,
      isSignedIn: clerk.isSignedIn
    });

    return () => {
      registerClerkTokenGetter(null, { isLoaded: false, isSignedIn: false });
    };
  }, [clerk]);

  useEffect(() => {
    if (!clerk) {
      if (hasLegacyToken()) {
        fetchMe();
      } else {
        setLoading(false);
      }
      return;
    }

    if (!clerk.isLoaded) return;

    if (clerk.isSignedIn) {
      fetchMe({ authMode: "clerk" });
      return;
    }

    if (hasLegacyToken()) {
      fetchMe();
      return;
    }

    cancelBootstrap();
    setUser(null);
    setOnboardingRequired(false);
    setLoading(false);
  }, [clerk, fetchMe, cancelBootstrap]);

  const login = async (email, password) => {
    const data = await apiRequest("/api/kitchen/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    cancelBootstrap();
    setToken(data.token);
    setUser(data.user);
    setOnboardingRequired(false);
    return data.user;
  };

  const establishSession = useCallback((token, nextUser) => {
    cancelBootstrap();
    setToken(token ?? null);
    setUser(nextUser ?? null);
    setOnboardingRequired(Boolean(nextUser?.onboardingRequired));
    setLastAuthError(null);
    setLoading(false);
  }, [cancelBootstrap]);

  useEffect(() => {
    if (!loading && (user || !lastAuthError || [401,403].includes(lastAuthError.status))) clearForeignShopping(user);
  }, [loading, user, lastAuthError]);

  const clearSession = useCallback(() => {
    clearForeignShopping(null);
    cancelBootstrap();
    setToken(null);
    setUser(null);
    setOnboardingRequired(false);
    setLastAuthError(null);
    setLoading(false);
  }, [cancelBootstrap]);

  const logout = useCallback(() => {
    const token = getToken();
    clearSession();

    if (clerk?.isSignedIn) {
      void clerk.signOut().catch(() => {
        // La sesion local ya quedo invalidada; ignoramos errores remotos.
      });
    }

    if (!token) return;

    void apiRequest("/api/kitchen/auth/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => {
      // La sesion local ya quedo invalidada; ignoramos errores remotos.
    });
  }, [clearSession, clerk]);

  const value = useMemo(
    () => ({
      user,
      loading,
      onboardingRequired,
      lastAuthError,
      clerkLoaded: clerk?.isLoaded ?? false,
      clerkSignedIn: clerk?.isSignedIn ?? false,
      login,
      logout,
      establishSession,
      clearSession,
      refreshUser: fetchMe,
      setUser,
      setOnboardingRequired
    }),
    [user, loading, onboardingRequired, lastAuthError, clerk, logout, establishSession, clearSession, fetchMe]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("AuthProvider faltante");
  return context;
}

// ── Clerk load error fallback ─────────────────────────────────────────────────
function ClerkErrorScreen() {
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", minHeight: "100dvh", padding: "24px",
      textAlign: "center", background: "var(--hf-surface, #f8fafc)", gap: "16px"
    }}>
      <div style={{
        width: 52, height: 52, borderRadius: "50%",
        background: "rgba(239,68,68,0.1)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: "22px"
      }}>⚠️</div>
      <p style={{
        margin: 0, fontSize: "15px", lineHeight: "1.6",
        color: "var(--hf-text-muted, #64748b)", maxWidth: 340
      }}>
        No hemos podido abrir tu sesión. Comprueba la conexión e inténtalo de nuevo.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{
          padding: "10px 22px", borderRadius: "999px",
          background: "var(--hf-brand, #4f46e5)", color: "#fff",
          border: "none", fontSize: "14px", fontWeight: 600, cursor: "pointer"
        }}
      >
        Reintentar
      </button>
    </div>
  );
}

const CLERK_INIT_TIMEOUT_MS = 10000;

export function ClerkEnabledAuthProvider({ children }) {
  const { getToken, isLoaded, isSignedIn, sessionId } = useClerkAuth();
  const clerk = useClerk();
  const [clerkLoadError, setClerkLoadError] = useState(false);

  const clerkAuth = useMemo(
    () => ({
      getToken,
      isLoaded,
      isSignedIn,
      sessionId,
      signOut: (...args) => clerk.signOut(...args)
    }),
    [clerk, getToken, isLoaded, isSignedIn, sessionId]
  );

  // If Clerk never signals isLoaded=true the app stays stuck in skeleton forever.
  // This happens when the Clerk FAPI rejects the origin (403 subdomain error),
  // when the publishable key is wrong, or when there is a network failure.
  // The timeout bails out gracefully and shows a user-facing error instead.
  useEffect(() => {
    if (isLoaded) return undefined;
    const timer = setTimeout(() => {
      console.error(
        "[clerk] Initialization timed out after " + CLERK_INIT_TIMEOUT_MS / 1000 + "s. " +
        "Possible causes: domain not configured in Clerk dashboard, " +
        "invalid VITE_CLERK_PUBLISHABLE_KEY, or FAPI network error."
      );
      setClerkLoadError(true);
    }, CLERK_INIT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  if (clerkLoadError && !isLoaded) {
    return <ClerkErrorScreen />;
  }

  return (
    <AuthProvider clerk={clerkAuth}>
      {children}
    </AuthProvider>
  );
}
