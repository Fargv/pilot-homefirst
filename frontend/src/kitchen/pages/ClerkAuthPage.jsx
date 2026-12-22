import ActionButton from "../components/ui/Button.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { SignIn, SignUp, useAuth as useClerkAuth, useClerk } from "@clerk/react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiRequest, fetchInviteDetails } from "../api.js";
import { resolvePostAuthRedirect } from "../authRedirect.js";
import { CLERK_AFTER_SIGN_UP_PATH, CLERK_STORAGE_BETA_INVITE_KEY, CLERK_STORAGE_INVITE_CODE_KEY, CLERK_STORAGE_INVITE_TOKEN_KEY } from "../clerk-shared.js";
import { useAuth } from "../auth";
import { AppLoadingScreen } from "../components/WeekPageSkeleton.jsx";
import Card from "../components/ui/Card";

const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const clerkCompletePath = "/auth/clerk/complete";
const clerkLoginPath = "/login";
const clerkSignUpPath = "/signup";
const clerkPostAuthPath = "/kitchen/semana";
const clerkAfterSignUpPath = CLERK_AFTER_SIGN_UP_PATH;
const fallbackHostedSignInUrl = import.meta.env.VITE_CLERK_HOSTED_SIGN_IN_URL || "";
const fallbackHostedSignUpUrl = import.meta.env.VITE_CLERK_HOSTED_SIGN_UP_URL || "";

function buildRouteWithSearch(path, values = {}) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    const safeValue = String(value || "").trim();
    if (!safeValue) return;
    params.set(key, safeValue);
  });
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function AuthShell({ kicker, title, subtitle, children }) {
  return (
    <div className="kitchen-app">
      <div className="kitchen-container kitchen-login-wrap">
        <Card className="kitchen-login-card kitchen-auth-card">
          <p className="kitchen-auth-kicker">{kicker}</p>
          <h2 className="kitchen-login-title">{title}</h2>
          <p className="kitchen-login-subtitle">{subtitle}</p>
          {children}
        </Card>
      </div>
    </div>
  );
}

function ClerkWidgetMount({ children }) {
  return <div className="kitchen-clerk-mount">{children}</div>;
}

export default function ClerkAuthPage({ mode = "sign-in" }) {
  if (!clerkPublishableKey) {
    const fallbackUrl = mode === "sign-up" ? fallbackHostedSignUpUrl : fallbackHostedSignInUrl;
    return (
      <AuthShell
        kicker="Acceso"
        title="Acceso temporalmente no disponible"
        subtitle="No hemos podido abrir el inicio de sesión."
      >
        <div className="kitchen-alert error">
          {import.meta.env.DEV ? "Falta configurar VITE_CLERK_PUBLISHABLE_KEY." : "Inténtalo más tarde. Si el problema continúa, contacta con soporte."}
        </div>
        {fallbackUrl ? (
          <div className="kitchen-actions">
            <a className="kitchen-button" href={fallbackUrl}>
              {mode === "sign-up" ? "Abrir registro seguro" : "Abrir acceso seguro"}
            </a>
          </div>
        ) : null}
      </AuthShell>
    );
  }

  return <ClerkAuthContent mode={mode} />;
}

function ClerkAuthContent({ mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, loading, onboardingRequired, lastAuthError, refreshUser, clearSession } = useAuth();
  const { isLoaded, isSignedIn } = useClerkAuth();
  const clerk = useClerk();
  const [finalBootstrapError, setFinalBootstrapError] = useState("");
  const [retryLoading, setRetryLoading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [inviteDetails, setInviteDetails] = useState(null);
  const [inviteDetailsLoaded, setInviteDetailsLoaded] = useState(false);
  const finalBootstrapErrorTimerRef = useRef(null);

  const inviteToken = String(
    searchParams.get("inviteToken")
    || searchParams.get("token")
    || searchParams.get("invite")
    || ""
  ).trim();
  const inviteCode = String(
    searchParams.get("inviteCode")
    || searchParams.get("code")
    || searchParams.get("invite")
    || ""
  ).replace(/\D/g, "").slice(0, 6);
  const betaInviteToken = String(
    searchParams.get("betaInvite")
    || window.sessionStorage.getItem(CLERK_STORAGE_BETA_INVITE_KEY)
    || ""
  ).trim();
  const [inviteFailure,setInviteFailure] = useState("");
  const [typedCode,setTypedCode] = useState(()=>sessionStorage.getItem(CLERK_STORAGE_INVITE_CODE_KEY) || "");
  const [betaInviteEmail, setBetaInviteEmail] = useState("");
  const inviteSearch = useMemo(
    () => ({
      inviteToken: inviteToken || undefined,
      inviteCode: inviteCode || undefined
    }),
    [inviteCode, inviteToken]
  );
  const loginRoute = useMemo(() => buildRouteWithSearch(clerkLoginPath, inviteSearch), [inviteSearch]);
  const signUpRoute = useMemo(() => buildRouteWithSearch(clerkSignUpPath, inviteSearch), [inviteSearch]);
  const completeRoute = useMemo(() => buildRouteWithSearch(clerkCompletePath, inviteSearch), [inviteSearch]);
  const onboardingRoute = useMemo(() => buildRouteWithSearch(clerkAfterSignUpPath, inviteSearch), [inviteSearch]);

  const pageCopy = useMemo(() => {
    if (mode === "sign-up") {
      return {
        kicker: "Registro",
        title: "Crea tu cuenta",
        subtitle: "Completa tu alta segura y continuaremos con la configuración del hogar."
      };
    }
    if (mode === "complete") {
      return {
        kicker: "Preparando tu cocina",
        title: "Terminando el acceso",
        subtitle: "Estamos conectando tu sesión segura con tu perfil de Lunchfy."
      };
    }
    return {
      kicker: "Acceso",
      title: "Entra a tu cocina",
      subtitle: "Inicia sesión con tu cuenta segura de Lunchfy."
    };
  }, [mode]);

  useEffect(() => {
    if (mode === "choice" || mode === "reset-password") {
      navigate(loginRoute, { replace: true });
    }
  }, [loginRoute, mode, navigate]);

  useEffect(() => {
    if (
      location.pathname === "/sign-in"
      || location.pathname.startsWith("/sign-in/")
      || location.pathname === "/signin"
      || location.pathname.startsWith("/signin/")
      || location.pathname.startsWith("/auth/clerk/sign-in")
    ) {
      navigate(loginRoute, { replace: true });
    } else if (
      location.pathname === "/sign-up"
      || location.pathname.startsWith("/sign-up/")
      || location.pathname.startsWith("/auth/clerk/sign-up")
    ) {
      navigate(signUpRoute, { replace: true });
    }
  }, [location.pathname, loginRoute, navigate, signUpRoute]);

  useEffect(() => {
    if (inviteToken) {
      window.sessionStorage.setItem(CLERK_STORAGE_INVITE_TOKEN_KEY, inviteToken);
    }
    if (inviteCode) {
      window.sessionStorage.setItem(CLERK_STORAGE_INVITE_CODE_KEY, inviteCode);
    }
  }, [inviteCode, inviteToken]);

  // Persist beta invite token and resolve email for pre-fill
  useEffect(() => {
    if (!betaInviteToken) return;
    window.sessionStorage.setItem(CLERK_STORAGE_BETA_INVITE_KEY, betaInviteToken);
    const controller = new AbortController();
    setBetaInviteEmail("");
    setInviteFailure("");
    apiRequest(`/api/kitchen/beta/validate?token=${encodeURIComponent(betaInviteToken)}`, { authMode: "none", signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) data.valid ? setBetaInviteEmail(data.email) : setInviteFailure("Este enlace no es válido o ha caducado. Abre el último correo de invitación."); })
      .catch(() => { if (!controller.signal.aborted) setInviteFailure("No hemos podido comprobar el enlace. Vuelve a intentarlo al crear el hogar."); });
    return () => controller.abort();
  }, [betaInviteToken]);

  useEffect(() => {
    if (!inviteToken) {
      setInviteDetails(null);
      setInviteDetailsLoaded(true);
      return undefined;
    }

    let active = true;
    setInviteDetailsLoaded(false);
    fetchInviteDetails(inviteToken).then((details) => {
      if (active) setInviteDetails(details);
    }).finally(() => {
      if (active) setInviteDetailsLoaded(true);
    });

    return () => { active = false; };
  }, [inviteToken]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    if (onboardingRequired) {
      setFinalBootstrapError("");
      navigate(onboardingRoute, { replace: true });
      return;
    }

    if (user?.id) {
      setFinalBootstrapError("");
      navigate(resolvePostAuthRedirect(searchParams, clerkPostAuthPath), { replace: true });
    }
  }, [isLoaded, isSignedIn, navigate, onboardingRequired, onboardingRoute, searchParams, user]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || loading || user?.id || onboardingRequired || !lastAuthError) return;
    if (finalBootstrapErrorTimerRef.current) {
      window.clearTimeout(finalBootstrapErrorTimerRef.current);
    }
    finalBootstrapErrorTimerRef.current = window.setTimeout(() => {
      const msg = lastAuthError?.code === "CLERK_API_UNAVAILABLE"
        ? "El proveedor de autenticación está temporalmente fuera de servicio. Tu sesión es válida — inténtalo de nuevo en unos segundos."
        : "No se pudo completar el acceso. Intentalo de nuevo.";
      setFinalBootstrapError(msg);
    }, 1200);
  }, [isLoaded, isSignedIn, lastAuthError, loading, onboardingRequired, user?.id]);

  useEffect(() => (
    () => {
      if (finalBootstrapErrorTimerRef.current) {
        window.clearTimeout(finalBootstrapErrorTimerRef.current);
      }
    }
  ), []);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    clearSession();
    await clerk.signOut({ redirectUrl: loginRoute });
  };

  const retryBootstrap = async () => {
    if (retryLoading) return;
    setRetryLoading(true);
    setFinalBootstrapError("");
    try {
      await refreshUser({ authMode: "clerk" });
    } finally {
      setRetryLoading(false);
    }
  };

  const isResolvingClerkHandoff = isLoaded && isSignedIn && (loading || (!user?.id && !onboardingRequired && !finalBootstrapError));
  const shouldWaitForInviteContext = Boolean(inviteToken) && !inviteDetailsLoaded;

  if ((mode === "choice" || mode === "reset-password") && !isSignedIn) {
    return (
      <AppLoadingScreen
        title="Preparando acceso"
        subtitle="Estamos abriendo la pantalla de acceso."
      />
    );
  }

  if (mode === "complete" && isResolvingClerkHandoff) {
    return (
      <AppLoadingScreen
        title="Preparando Lunchfy"
        subtitle="Estamos abriendo tu cocina con tu sesión segura."
      />
    );
  }

  if (isResolvingClerkHandoff) {
    return (
      <AppLoadingScreen
        title="Preparando Lunchfy"
        subtitle="Estamos terminando tu acceso y recuperando tu perfil."
      />
    );
  }

  if (shouldWaitForInviteContext) {
    return (
      <AppLoadingScreen
        title="Preparando invitación"
        subtitle="Estamos cargando el contexto de tu hogar."
      />
    );
  }

  if (isSignedIn && finalBootstrapError) {
    return (
      <AuthShell
        kicker={pageCopy.kicker}
        title={pageCopy.title}
        subtitle={pageCopy.subtitle}
      >
        <div className="kitchen-alert error">{finalBootstrapError}</div>
        <div className="kitchen-alert info">
          Tu sesión segura está activa, pero Lunchfy todavía no pudo terminar el acceso.
        </div>
        <div className="kitchen-actions" style={{ alignItems: "center" }}>
          <ActionButton keepLayout variant="primary" loading={retryLoading} type="button" className="kitchen-button" disabled={retryLoading || signingOut} onClick={retryBootstrap}>
            {retryLoading ? "Reintentando..." : "Reintentar"}
          </ActionButton>
          <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" disabled={retryLoading || signingOut} onClick={signOut}>
            {signingOut ? "Saliendo..." : "Cambiar cuenta"}
          </ActionButton>
        </div>
      </AuthShell>
    );
  }

  if (mode === "complete" && !isSignedIn) {
    return (
      <AuthShell
        kicker={pageCopy.kicker}
        title={pageCopy.title}
        subtitle={pageCopy.subtitle}
      >
        <div className="kitchen-alert info">
          Si acabas de crear la cuenta, revisa tu email y completa la verificación. Cuando la sesión quede activa, Lunchfy continuará automáticamente.
        </div>
        <div className="kitchen-actions">
          <ActionButton keepLayout variant="primary" type="button" className="kitchen-button" onClick={() => navigate(loginRoute)}>
            Iniciar sesión
          </ActionButton>
          <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={() => navigate(signUpRoute)}>
            Crear cuenta
          </ActionButton>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      kicker={pageCopy.kicker}
      title={pageCopy.title}
      subtitle={pageCopy.subtitle}
    >
      {searchParams.get("deleted")==="1" && <p role="status">{searchParams.has("warning") ? "Perfil eliminado. Queda pendiente cerrar la cuenta de acceso. Contacta con soporte." : "Tu perfil se ha eliminado."}</p>}
      {inviteToken || inviteCode ? (
        <div className="kitchen-alert info">
          {inviteDetails?.householdName
            ? `Te han invitado a unirte a ${inviteDetails.householdName}.`
            : "Este acceso está vinculado a una invitación de hogar."}{" "}
          {inviteDetails?.recipientEmail ? `Usa el email ${inviteDetails.recipientEmail} para continuar.` : ""}
        </div>
      ) : null}

      {betaInviteToken && mode === "sign-up" ? (
        <div role="status" className={inviteFailure ? "kitchen-alert" : "kitchen-alert success"}>
          {inviteFailure || (betaInviteEmail
            ? `Invitación confirmada. Crea tu cuenta con ${betaInviteEmail}.`
            : "Usa el correo al que llegó tu invitación. La comprobaremos al crear el hogar.")}
        </div>
      ) : null}

      {mode === "sign-up" && !inviteToken && !inviteCode && !betaInviteToken && (
        <label className="kitchen-ui-input-group">Código de hogar (opcional)
          <input className="kitchen-ui-input" inputMode="numeric" value={typedCode} onChange={e=>{
            const code=e.target.value.replace(/[^0-9]/g,"").slice(0,6);
            setTypedCode(code);
            if(code.length===6) sessionStorage.setItem(CLERK_STORAGE_INVITE_CODE_KEY,code);
            else sessionStorage.removeItem(CLERK_STORAGE_INVITE_CODE_KEY);
          }}/>
          <small>{typedCode && typedCode.length!==6 ? "El código debe tener seis cifras." : "Comprobaremos el código después del registro. Para la beta, abre el enlace del correo."}</small>
        </label>
      )}
      <ClerkWidgetMount>
        {mode === "sign-up" ? (
          <SignUp
            routing="path"
            path="/signup"
            signInUrl={loginRoute}
            forceRedirectUrl={onboardingRoute}
            fallbackRedirectUrl={onboardingRoute}
            initialValues={betaInviteEmail ? { emailAddress: betaInviteEmail } : undefined}
          />
        ) : (
          <SignIn
            routing="path"
            path="/login"
            signUpUrl={signUpRoute}
            forceRedirectUrl={completeRoute}
            fallbackRedirectUrl={completeRoute}
          />
        )}
      </ClerkWidgetMount>
    </AuthShell>
  );
}
