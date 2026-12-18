import React, { useEffect, useMemo, useRef, useState } from "react";
import { useClerk, useUser } from "@clerk/react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Card from "../components/ui/Card";
import { apiRequest, fetchInviteDetails } from "../api.js";
import { CLERK_STORAGE_INVITE_CODE_KEY, CLERK_STORAGE_INVITE_TOKEN_KEY, CLERK_STORAGE_BETA_INVITE_KEY } from "../clerk-shared.js";
import { useAuth } from "../auth";
import { isUserLimitReachedError } from "../subscription.js";
import { AppLoadingScreen } from "../components/WeekPageSkeleton.jsx";

import { canUseDinnersFeature } from "../subscription.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const BASIC_PLAN = "basic";
const LOGIN_PATH = "/login";

// Steps 1 (Cuenta) and 2 (Verificación) are now handled externally by Clerk.
// This page starts at step Hogar (household).
const STEP_LABELS = [
  { step: 1, label: "Hogar", short: "Hogar" },
  { step: 2, label: "Plan", short: "Plan" },
  { step: 3, label: "Perfil", short: "Perfil" },
  { step: 4, label: "Preferencias", short: "Prefs." },
];

const PHASE_STEP = {
  household: 1,
  plan: 2,
  profile: 3,
  preferences: 4,
};

const PHASE_TITLE = {
  household: "Tu hogar",
  plan: "Elige tu plan",
  profile: "Tu perfil",
  preferences: "Tus preferencias",
};

const PHASE_SUBTITLE = {
  household: "Elige si creas tu propio hogar o te unes a uno existente.",
  plan: "Empieza gratis y amplía cuando lo necesites.",
  profile: "¿Cómo quieres que te vea tu hogar?",
  preferences: "Ajusta tus preferencias antes de entrar.",
};

const PLANS = [
  {
    id: "basic",
    name: "Basic",
    price: "Gratis",
    features: [
      "Hasta 3 miembros del hogar",
      "Hasta 4 comensales sin cuenta",
      "Planificación semanal completa",
      "Lista de la compra",
    ],
    available: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: "Próximamente",
    features: [
      "Hasta 8 miembros",
      "Hasta 12 comensales",
      "Presupuesto de compra",
      "Randomización avanzada del menú",
    ],
    available: false,
  },
  {
    id: "premium",
    name: "Premium",
    price: "Próximamente",
    features: [
      "Miembros y comensales ilimitados",
      "Todo lo de Pro",
      "Paquetes de recetas del catálogo",
    ],
    available: false,
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizeDigitCode(v) {
  return String(v || "").replace(/\D/g, "").slice(0, 6);
}

function buildDefaultHouseholdName(name) {
  const safe = String(name || "").trim();
  return safe ? `${safe} - Hogar` : "Mi hogar";
}

// ─── Stable sub-components ───────────────────────────────────────────────────

function StepIndicator({ currentStep, skipHousehold, skipPlan }) {
  return (
    <div className="kitchen-onboarding-stepper" aria-label="Progreso del registro">
      {STEP_LABELS.map(({ step, label, short }) => {
        const isSkipped = (skipHousehold && step === 1) || (skipPlan && step === 2);
        const isCurrent = currentStep === step;
        const isDone = currentStep > step && !isSkipped;
        return (
          <div
            key={step}
            className={[
              "kitchen-onboarding-step",
              isCurrent ? "is-current" : "",
              isDone ? "is-complete" : "",
              isSkipped ? "is-disabled" : "",
            ].filter(Boolean).join(" ")}
            aria-label={label}
          >
            <span className="kitchen-onboarding-step-index">
              {isDone ? "✓" : step}
            </span>
            <span className="kitchen-onboarding-step-label">
              <span className="kitchen-onboarding-step-label-full">{label}</span>
              <span className="kitchen-onboarding-step-label-short">{short}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Toggle({ id, label, description, checked, onChange }) {
  return (
    <div className="kitchen-field kitchen-toggle-field">
      <div className="kitchen-toggle-row">
        <span className="kitchen-label">{label}</span>
        <label className="kitchen-toggle" htmlFor={id}>
          <input
            id={id}
            type="checkbox"
            className="kitchen-toggle-input"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span className="kitchen-toggle-track" />
        </label>
      </div>
      {description ? <p className="kitchen-muted">{description}</p> : null}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ClerkOnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const clerk = useClerk();
  const { user: clerkUser, isLoaded: clerkIsLoaded, isSignedIn } = useUser();
  const { user, setUser, setOnboardingRequired, refreshUser, clearSession } = useAuth();

  // ── Phase ────────────────────────────────────────────────────────────
  // Credentials and email verification are handled by Clerk externally.
  // This page always starts at "household" (adjusted to "profile" for invite flow).
  const [phase, setPhase] = useState("household");
  const phaseInitializedRef = useRef(false);

  // ── Form ─────────────────────────────────────────────────────────────
  const [form, setForm] = useState({
    inviteToken: "",
    inviteCode: "",
    householdMode: "",
    householdName: "",
    selectedPlan: BASIC_PLAN,
    displayName: "",
    dinnersEnabled: false,
    avoidRepeatsEnabled: false,
    avoidRepeatsWeeks: 1,
    active: true,
    canCook: true,
    dinnerActive: true,
    dinnerCanCook: true,
    betaToken: "",
    birthYear: "",
    termsAccepted: false,
    privacyAccepted: false,
  });

  // ── Status ───────────────────────────────────────────────────────────
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [betaError, setBetaError] = useState("");
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [inviteInput, setInviteInput] = useState("");
  const draftKey = clerkUser?.id ? "lunchfy:setup:" + clerkUser.id : null;
  const [loginRedirecting, setLoginRedirecting] = useState(false);

  // ── Invite details ────────────────────────────────────────────────────
  const [inviteDetails, setInviteDetails] = useState(null);
  const [inviteLoaded, setInviteLoaded] = useState(false);

  // ── Household code validation ─────────────────────────────────────────
  const [codeValidating, setCodeValidating] = useState(false);
  const [validatedCode, setValidatedCode] = useState("");
  const [validatedHousehold, setValidatedHousehold] = useState(null);

  // ── Submit lock ───────────────────────────────────────────────────────
  const finalStartedRef = useRef(false);

  // ─── Derived values ───────────────────────────────────────────────────────

  const normalizedInviteCode = normalizeDigitCode(form.inviteCode);
  const isInviteFlow = Boolean(form.inviteToken);
  const inviteInvalid = isInviteFlow && inviteLoaded && !inviteDetails?.householdName;
  const isCreateMode = form.householdMode === "create";
  const isJoinMode = form.householdMode === "join";
  const skipPlan = !isCreateMode;
  const currentStep = PHASE_STEP[phase] ?? 1;

  // ─── Effects ──────────────────────────────────────────────────────────────

  // Redirect to app once fully onboarded
  useEffect(() => {
    if (user?.id && !user?.onboardingRequired) {
      navigate("/kitchen/semana", { replace: true });
    }
  }, [navigate, user]);

  // Local fallback for direct mounts: signed-out visitors belong on login.
  useEffect(() => {
    if (!clerkIsLoaded) return;
    if (!isSignedIn) {
      navigate(`${LOGIN_PATH}?next=%2Fkitchen%2Fsemana`, { replace: true });
    }
  }, [clerkIsLoaded, isSignedIn, navigate]);

  // One-time phase initialization: this page always lands on "household".
  useEffect(() => {
    if (!clerkIsLoaded || !isSignedIn || phaseInitializedRef.current) return;
    if (form.inviteToken && !inviteLoaded) return; // wait for invite details first
    phaseInitializedRef.current = true;
    setPhase("household");
    // No invite token → "household" is already the initial state
  }, [clerkIsLoaded, isSignedIn, form.inviteToken, inviteLoaded]);

  // Read invite token/code from URL params or sessionStorage on mount
  useEffect(() => {
    const token = String(
      searchParams.get("inviteToken")
      || searchParams.get("token")
      || searchParams.get("invite")
      || window.sessionStorage.getItem(CLERK_STORAGE_INVITE_TOKEN_KEY)
      || ""
    ).trim();
    const code = normalizeDigitCode(
      searchParams.get("inviteCode")
      || searchParams.get("code")
      || window.sessionStorage.getItem(CLERK_STORAGE_INVITE_CODE_KEY)
      || ""
    );

    setForm((prev) => ({
      ...prev,
      inviteToken: prev.inviteToken || token,
      inviteCode: prev.inviteCode || code,
      householdMode: prev.householdMode || (token || code ? "join" : prev.householdMode),
    }));

    if (token) window.sessionStorage.setItem(CLERK_STORAGE_INVITE_TOKEN_KEY, token);
    if (code) window.sessionStorage.setItem(CLERK_STORAGE_INVITE_CODE_KEY, code);
  }, [searchParams]);

  // Read beta invite token from URL or sessionStorage
  useEffect(() => {
    const token = String(
      searchParams.get("betaInvite")
      || window.sessionStorage.getItem(CLERK_STORAGE_BETA_INVITE_KEY)
      || ""
    ).trim();
    if (token) {
      setForm((prev) => ({ ...prev, betaToken: prev.betaToken || token }));
      window.sessionStorage.setItem(CLERK_STORAGE_BETA_INVITE_KEY, token);
    }
  }, [searchParams]);

  // Fetch invite details from API when inviteToken is known
  useEffect(() => {
    if (!form.inviteToken) {
      setInviteDetails(null);
      setInviteLoaded(true);
      return undefined;
    }

    let active = true;
    setInviteLoaded(false);
    fetchInviteDetails(form.inviteToken).then((details) => {
      if (active) setInviteDetails(details);
    }).finally(() => {
      if (active) setInviteLoaded(true);
    });

    return () => { active = false; };
  }, [form.inviteToken]);

  // Keep the draft in this tab only. Never restore consents or credentials.
  useEffect(() => {
    if (!draftKey) return;
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey));
      if (draft) {
        const { displayName, householdName, selectedPlan, dinnersEnabled, avoidRepeatsEnabled,
          avoidRepeatsWeeks, active, canCook, dinnerActive, dinnerCanCook, birthYear } = draft;
        setForm(prev => ({ ...prev, displayName, householdName, selectedPlan, dinnersEnabled,
          avoidRepeatsEnabled, avoidRepeatsWeeks, active, canCook, dinnerActive, dinnerCanCook, birthYear }));
      }
    } catch { /* Storage may be disabled. */ }
  }, [draftKey]);

  useEffect(() => {
    if (!draftKey || loginRedirecting || phase === "household" || finalStartedRef.current) return;
    const { displayName, householdName, selectedPlan, dinnersEnabled, avoidRepeatsEnabled,
      avoidRepeatsWeeks, active, canCook, dinnerActive, dinnerCanCook, birthYear } = form;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ displayName, householdName, selectedPlan,
        dinnersEnabled, avoidRepeatsEnabled, avoidRepeatsWeeks, active, canCook,
        dinnerActive, dinnerCanCook, birthYear }));
    } catch { /* The in-memory form still works. */ }
  }, [draftKey, form, phase, loginRedirecting]);

  // Auto-fill displayName and householdName from Clerk user profile
  useEffect(() => {
    const suggested = clerkUser?.fullName || clerkUser?.firstName || "";
    setForm((prev) => ({
      ...prev,
      displayName: prev.displayName || suggested,
      householdName: prev.householdName || buildDefaultHouseholdName(suggested),
    }));
  }, [clerkUser]);

  // Reset household validation when the code input changes
  useEffect(() => {
    if (validatedCode && validatedCode !== normalizedInviteCode) {
      setValidatedCode("");
      setValidatedHousehold(null);
    }
  }, [normalizedInviteCode, validatedCode]);

  // ─── Handlers ────────────────────────────────────────────────────────────

  const updateField = (field, value) => {
    setError("");
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // ── Step 1: Household ─────────────────────────────────────────────────────

  const validateHouseholdCode = async () => {
    if (codeValidating || normalizedInviteCode.length !== 6) return;
    setError("");
    setCodeValidating(true);
    setValidatedHousehold(null);
    try {
      const data = await apiRequest(`/api/kitchen/auth/resolve-household/${normalizedInviteCode}`);
      setValidatedCode(normalizedInviteCode);
      setValidatedHousehold({ name: data?.household?.name || "" });
    } catch (err) {
      setValidatedCode("");
      setValidatedHousehold(null);
      if (isUserLimitReachedError(err)) {
        setError("Este hogar ha alcanzado el límite de usuarios de su plan actual.");
      } else {
        setError(err.message || "No encontramos ningún hogar con ese código.");
      }
    } finally {
      setCodeValidating(false);
    }
  };

  const canContinueHousehold = useMemo(() => {
    if (isCreateMode) return true;
    if (!isJoinMode) return false;
    if (isInviteFlow) return Boolean(inviteDetails?.householdName);
    return Boolean(validatedHousehold?.name) && validatedCode === normalizedInviteCode;
  }, [inviteDetails?.householdName, isCreateMode, isInviteFlow, isJoinMode, normalizedInviteCode, validatedCode, validatedHousehold?.name]);

  const submitHousehold = async () => {
    if (!canContinueHousehold || checkingAccess) return;
    setError("");
    setBetaError("");
    if (isCreateMode) {
      setCheckingAccess(true);
      try {
        let betaToken = form.betaToken;
        if (inviteInput.trim()) {
          const value = inviteInput.trim();
          betaToken = value.includes("?") ? new URLSearchParams(value.split("?")[1]).get("betaInvite") : value;
          if (!betaToken) throw new Error("Pega el enlace de invitación a la beta.");
        }
        await apiRequest("/api/kitchen/auth/clerk/beta-access", {
          method: "POST", authMode: "clerk", body: JSON.stringify({ betaToken })
        });
        updateField("betaToken", betaToken);
      } catch (err) {
        setError(err.message || "No pudimos comprobar la invitación.");
        return;
      } finally {
        setCheckingAccess(false);
      }
    }
    setPhase(isCreateMode ? "plan" : "profile");
  };

  // ── Step 2: Plan (create mode only) ──────────────────────────────────────

  const submitPlan = () => {
    setError("");
    setPhase("profile");
  };

  // ── Step 3: Profile ───────────────────────────────────────────────────────

  const currentYear = new Date().getFullYear();
  const birthYearNum = Number(form.birthYear);
  const birthYearValid = birthYearNum >= 1900 && birthYearNum <= currentYear - 16;
  const canContinueProfile = Boolean(String(form.displayName || "").trim()) && birthYearValid;

  const submitProfile = (event) => {
    event.preventDefault();
    if (!canContinueProfile) {
      setError("El nombre visible es obligatorio.");
      return;
    }
    setError("");
    setPhase("preferences");
  };

  // ── Step 4: Preferences + finalize ───────────────────────────────────────

  const canSubmitFinal = useMemo(() => {
    if (!canContinueProfile) return false;
    if (isCreateMode && !String(form.householdName || "").trim()) return false;
    if (isCreateMode && form.avoidRepeatsEnabled) {
      const w = Number(form.avoidRepeatsWeeks);
      if (!Number.isInteger(w) || w < 1 || w > 12) return false;
    }
    if (!form.termsAccepted || !form.privacyAccepted) return false;
    return true;
  }, [canContinueProfile, form.avoidRepeatsEnabled, form.avoidRepeatsWeeks, form.householdName, form.termsAccepted, form.privacyAccepted, isCreateMode]);

  const submitFinal = async (event) => {
    event.preventDefault();
    if (!canSubmitFinal || finalStartedRef.current || loading) return;

    finalStartedRef.current = true;
    setLoading(true);
    setError("");

    try {
      const data = await apiRequest("/api/kitchen/auth/clerk/onboarding", {
        method: "POST",
        authMode: "clerk",
        body: JSON.stringify({
          displayName: String(form.displayName || "").trim(),
          householdName: isCreateMode ? String(form.householdName || "").trim() : undefined,
          selectedPlan: isCreateMode ? (form.selectedPlan || BASIC_PLAN) : undefined,
          dinnersEnabled: isCreateMode ? Boolean(form.dinnersEnabled) : undefined,
          avoidRepeatsEnabled: isCreateMode ? Boolean(form.avoidRepeatsEnabled) : undefined,
          avoidRepeatsWeeks: isCreateMode ? Number(form.avoidRepeatsWeeks || 1) : undefined,
          active: Boolean(form.active),
          canCook: Boolean(form.canCook),
          dinnerActive: Boolean(form.dinnerActive),
          dinnerCanCook: Boolean(form.dinnerCanCook),
          inviteCode: isJoinMode && !form.inviteToken ? normalizedInviteCode : undefined,
          inviteToken: form.inviteToken || undefined,
          betaToken: isCreateMode ? (form.betaToken || undefined) : undefined,
          birthYear: birthYearNum || undefined,
          termsAccepted: form.termsAccepted,
          privacyAccepted: form.privacyAccepted,
        }),
      });
      window.sessionStorage.removeItem(CLERK_STORAGE_INVITE_TOKEN_KEY);
      window.sessionStorage.removeItem(CLERK_STORAGE_INVITE_CODE_KEY);
      window.sessionStorage.removeItem(CLERK_STORAGE_BETA_INVITE_KEY);
      if (draftKey) sessionStorage.removeItem(draftKey);
      setUser(data.user);
      setOnboardingRequired(false);
      await refreshUser({ authMode: "clerk" });
      navigate("/kitchen/semana", { replace: true });
    } catch (err) {
      finalStartedRef.current = false;
      const isBetaError = err.message && (
        err.message.includes("beta privada") ||
        err.message.includes("invitación") ||
        err.message.includes("invitacion")
      );
      if (isBetaError) {
        setBetaError(err.message);
        setPhase("household");
        setError("");
      } else {
        setError(err.message || "No pudimos terminar tu registro. Inténtalo de nuevo.");
      }
    } finally {
      setLoading(false);
    }
  };

  // ── Navigation ────────────────────────────────────────────────────────────

  const goBack = () => {
    setError("");
    if (phase === "plan") { setPhase("household"); return; }
    if (phase === "profile") { setPhase(isCreateMode ? "plan" : "household"); return; }
    if (phase === "preferences") { setPhase("profile"); }
  };

  const canGoBack = phase === "plan" || phase === "profile" || phase === "preferences";

  const goToLogin = async () => {
    if (loginRedirecting) return;
    setLoginRedirecting(true);
    if (draftKey) sessionStorage.removeItem(draftKey);
    setError("");
    clearSession();
    try {
      if (clerkIsLoaded && isSignedIn) {
        await clerk.signOut({ redirectUrl: LOGIN_PATH });
        return;
      }
    } catch {
      // Fall back to client navigation if Clerk sign-out cannot complete.
    }
    navigate(LOGIN_PATH, { replace: true });
  };

  // ─── Loading / redirecting states ─────────────────────────────────────────

  if (!clerkIsLoaded || !isSignedIn) {
    return (
      <AppLoadingScreen
        title="Preparando tu registro"
        subtitle="Estamos verificando tu acceso seguro con Clerk."
      />
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="kitchen-app">
      <div className="kitchen-container kitchen-login-wrap">
        <Card className="kitchen-login-card kitchen-auth-card kitchen-onboarding-card">

          <header className="kitchen-auth-header">
            <span className="kitchen-auth-kicker">Configura tu cocina</span>
            <h2 className="kitchen-login-title">{PHASE_TITLE[phase]}</h2>
            <p className="kitchen-login-subtitle">
              {isInviteFlow && phase === "household"
                ? "Confirma que quieres unirte a este hogar."
                : PHASE_SUBTITLE[phase]}
            </p>
          </header>

          <StepIndicator currentStep={currentStep} skipHousehold={isInviteFlow} skipPlan={skipPlan} />

          {isInviteFlow && inviteDetails?.householdName && phase !== "household" ? (
            <div className="kitchen-alert info">
              Te estás uniendo a <strong>{inviteDetails.householdName}</strong>.
            </div>
          ) : null}

          {betaError ? (
            <div className="kitchen-alert error" role="alert" style={{ marginBottom: 12 }}>
              <strong>Beta privada</strong>
              <br />
              {betaError}
            </div>
          ) : null}

          {error ? <div className="kitchen-alert error" role="alert">{error}</div> : null}

          {/* ── HOUSEHOLD ──────────────────────────────────────────────── */}
          {phase === "household" ? (
            <div className="kitchen-onboarding-panel">

              {isInviteFlow ? (
                // ── Invite flow: no create/join choice ──────────────────────
                !inviteLoaded ? (
                  <p className="kitchen-muted" style={{ textAlign: "center", padding: "16px 0" }}>
                    Cargando tu invitación...
                  </p>
                ) : inviteInvalid ? (
                  // Token invalid/expired: show error then fallback to normal choice
                  <>
                    <div className="kitchen-alert error">
                      La invitación no es válida o ha expirado. Elige cómo continuar:
                    </div>
                    <div className="kitchen-onboarding-choice-grid">
                      <button
                        type="button"
                        className={`kitchen-onboarding-choice-card${isCreateMode ? " is-selected" : ""}`}
                        disabled={checkingAccess}
                      onClick={() => { setBetaError(""); updateField("householdMode", "create"); }}
                      >
                        <span className="kitchen-onboarding-choice-kicker">Opción A</span>
                        <strong>Crear un hogar nuevo</strong>
                        <p>Empezarás con tu propio hogar y el plan Basic.</p>
                      </button>
                      <button
                        type="button"
                        className={`kitchen-onboarding-choice-card${isJoinMode ? " is-selected" : ""}`}
                        disabled={checkingAccess}
                      onClick={() => { setBetaError(""); updateField("householdMode", "join"); }}
                      >
                        <span className="kitchen-onboarding-choice-kicker">Opción B</span>
                        <strong>Unirme a un hogar existente</strong>
                        <p>Entra con el código de 6 dígitos que te compartió tu hogar.</p>
                      </button>
                    </div>
                  </>
                ) : (
                  // Valid invite: confirmed household, no manual selection needed
                  <div className="kitchen-onboarding-resolved-card">
                    <strong>{inviteDetails.householdName}</strong>
                    <p>Invitación válida. Pulsa Continuar para seguir.</p>
                  </div>
                )
              ) : (
                // ── Normal flow: create or join choice ──────────────────────
                <>
                  <div className="kitchen-onboarding-choice-grid">
                    <button
                      type="button"
                      className={`kitchen-onboarding-choice-card${isCreateMode ? " is-selected" : ""}`}
                      onClick={() => updateField("householdMode", "create")}
                    >
                      <span className="kitchen-onboarding-choice-kicker">Opción A</span>
                      <strong>Crear un hogar nuevo</strong>
                      <p>Empezarás con tu propio hogar. Elegirás el plan en el siguiente paso.</p>
                    </button>
                    <button
                      type="button"
                      className={`kitchen-onboarding-choice-card${isJoinMode ? " is-selected" : ""}`}
                      onClick={() => updateField("householdMode", "join")}
                    >
                      <span className="kitchen-onboarding-choice-kicker">Opción B</span>
                      <strong>Unirme a un hogar existente</strong>
                      <p>Entra con el código de 6 dígitos que te compartió tu hogar.</p>
                    </button>
                  </div>

                  {isJoinMode ? (
                    <div className="kitchen-onboarding-substep">
                      <h3 className="kitchen-onboarding-section-title">Código del hogar</h3>
                      <label className="kitchen-ui-input-group" htmlFor="su-hcode">
                        <span className="kitchen-login-label">CÓDIGO DE 6 DÍGITOS</span>
                        <input
                          id="su-hcode"
                          className="kitchen-ui-input"
                          inputMode="numeric"
                          placeholder="123456"
                          maxLength={6}
                          value={normalizedInviteCode}
                          onChange={(e) => updateField("inviteCode", e.target.value)}
                        />
                      </label>
                      <div className="kitchen-onboarding-inline-actions">
                        <button
                          type="button"
                          className="kitchen-button secondary"
                          disabled={codeValidating || normalizedInviteCode.length !== 6}
                          onClick={validateHouseholdCode}
                        >
                          {codeValidating ? "Validando..." : "Validar código"}
                        </button>
                      </div>
                      {validatedHousehold?.name ? (
                        <div className="kitchen-onboarding-resolved-card">
                          <strong>{validatedHousehold.name}</strong>
                          <p>Código correcto. Puedes continuar.</p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {isCreateMode && (
                    <label className="kitchen-ui-input-group">
                      {form.betaToken ? "Invitación detectada. Puedes sustituirla aquí." : "Enlace de invitación si estás en la beta privada"}
                      <input className="kitchen-ui-input" value={inviteInput} disabled={checkingAccess}
                        placeholder="Pega aquí el enlace del correo" onChange={event => setInviteInput(event.target.value)} />
                    </label>
                  )}

                  {isCreateMode ? (
                    <p className="kitchen-auth-hint">
                      Podrás invitar a miembros de tu hogar después de entrar.
                    </p>
                  ) : null}
                </>
              )}

              <div className="kitchen-onboarding-footer">
                <div />
                <button
                  type="button"
                  className="kitchen-ui-button kitchen-login-submit"
                  disabled={!canContinueHousehold || checkingAccess}
                  onClick={submitHousehold}
                >
                  {checkingAccess ? "Comprobando acceso…" : "Continuar"}
                </button>
              </div>
            </div>
          ) : null}

          {/* ── PLAN ───────────────────────────────────────────────────── */}
          {phase === "plan" ? (
            <div className="kitchen-onboarding-panel">
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {PLANS.map((plan) => {
                  const isSelected = form.selectedPlan === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      className={`kitchen-onboarding-choice-card${isSelected ? " is-selected" : ""}`}
                      disabled={!plan.available}
                      onClick={() => plan.available && updateField("selectedPlan", plan.id)}
                      style={{
                        textAlign: "left",
                        opacity: plan.available ? 1 : 0.52,
                        cursor: plan.available ? "pointer" : "not-allowed",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <strong style={{ fontSize: 15 }}>{plan.name}</strong>
                        {plan.available ? (
                          <span style={{ fontSize: 13, fontWeight: 700, color: "#16a34a" }}>{plan.price}</span>
                        ) : (
                          <span style={{ fontSize: 10, fontWeight: 700, background: "#f3f4f6", color: "#6b7280", padding: "2px 9px", borderRadius: 999 }}>
                            Próximamente
                          </span>
                        )}
                      </div>
                      <ul style={{ margin: 0, padding: "0 0 0 16px", fontSize: 12, color: "#4b5563", lineHeight: 1.7 }}>
                        {plan.features.map((f) => <li key={f}>{f}</li>)}
                      </ul>
                    </button>
                  );
                })}
              </div>

              <div className="kitchen-onboarding-footer">
                <button type="button" className="kitchen-button secondary" onClick={goBack}>
                  Volver
                </button>
                <button
                  type="button"
                  className="kitchen-ui-button kitchen-login-submit"
                  disabled={!form.selectedPlan}
                  onClick={submitPlan}
                >
                  Continuar
                </button>
              </div>
            </div>
          ) : null}

          {/* ── PROFILE ────────────────────────────────────────────────── */}
          {phase === "profile" ? (
            <form className="kitchen-onboarding-form" onSubmit={submitProfile} noValidate>
              <label className="kitchen-ui-input-group" htmlFor="su-displayname">
                <span className="kitchen-login-label">NOMBRE VISIBLE</span>
                <input
                  id="su-displayname"
                  className={`kitchen-ui-input${canContinueProfile ? " is-valid" : ""}`}
                  type="text"
                  autoComplete="name"
                  placeholder="¿Cómo te llaman?"
                  value={form.displayName}
                  onChange={(e) => updateField("displayName", e.target.value)}
                />
              </label>
              <p className="kitchen-auth-hint">
                Tu hogar te verá con este nombre. Se usará para generar tus iniciales en el avatar.
              </p>

              <label className="kitchen-ui-input-group" htmlFor="su-birthyear">
                <span className="kitchen-login-label">AÑO DE NACIMIENTO</span>
                <span className="kitchen-auth-hint">Lo usamos para comprobar la edad mínima de 16 años.</span>
                <select
                  id="su-birthyear"
                  className="kitchen-ui-input kitchen-ui-select"
                  value={form.birthYear}
                  onChange={(e) => updateField("birthYear", e.target.value)}
                >
                  <option value="">-- Selecciona tu año de nacimiento --</option>
                  {Array.from({ length: currentYear - 1900 - 15 }, (_, i) => currentYear - 16 - i).map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </label>
              {form.birthYear && !birthYearValid ? (
                <p className="kitchen-auth-hint" style={{ color: "var(--danger-text, #dc2626)" }}>
                  Debes tener al menos 16 años para usar Lunchfy.
                </p>
              ) : null}

              <div className="kitchen-onboarding-footer">
                {canGoBack ? (
                  <button type="button" className="kitchen-button secondary" onClick={goBack}>
                    Volver
                  </button>
                ) : <div />}
                <button
                  type="submit"
                  className="kitchen-ui-button kitchen-login-submit"
                  disabled={!canContinueProfile}
                >
                  Continuar
                </button>
              </div>
            </form>
          ) : null}

          {/* ── PREFERENCES ────────────────────────────────────────────── */}
          {phase === "preferences" ? (
            <form className="kitchen-onboarding-form" onSubmit={submitFinal} noValidate>
              {isCreateMode ? (
                <section className="kitchen-onboarding-section">
                  <h3 className="kitchen-onboarding-section-title">Preferencias del hogar</h3>

                  <label className="kitchen-ui-input-group" htmlFor="su-hname">
                    <span className="kitchen-login-label">NOMBRE DEL HOGAR</span>
                    <input
                      id="su-hname"
                      className="kitchen-ui-input"
                      type="text"
                      placeholder="Mi hogar"
                      value={form.householdName}
                      onChange={(e) => updateField("householdName", e.target.value)}
                    />
                  </label>

                  {/* Dinner household preference — only show for Pro/Premium plans */}
                  {canUseDinnersFeature(form.selectedPlan) ? (
                    <Toggle
                      id="su-dinners"
                      label="Planificamos cenas"
                      description="Actívalo si también queréis organizar cenas dentro del hogar."
                      checked={form.dinnersEnabled}
                      onChange={(v) => updateField("dinnersEnabled", v)}
                    />
                  ) : null}

                  <Toggle
                    id="su-avoidrepeats"
                    label="Evitar repetir platos"
                    description="Lunchfy intentará espaciar los platos para que el menú sea más variado."
                    checked={form.avoidRepeatsEnabled}
                    onChange={(v) => updateField("avoidRepeatsEnabled", v)}
                  />

                  {form.avoidRepeatsEnabled ? (
                    <label className="kitchen-ui-input-group" htmlFor="su-repeatweeks">
                      <span className="kitchen-login-label">SEMANAS SIN REPETIR</span>
                      <input
                        id="su-repeatweeks"
                        className="kitchen-ui-input"
                        type="number"
                        min="1"
                        max="12"
                        value={form.avoidRepeatsWeeks}
                        onChange={(e) => updateField("avoidRepeatsWeeks", Number(e.target.value || 1))}
                      />
                    </label>
                  ) : null}
                </section>
              ) : null}

              <section className="kitchen-onboarding-section">
                <h3 className="kitchen-onboarding-section-title">Tus preferencias personales</h3>

                <Toggle
                  id="su-active"
                  label="Contarme como comensal por defecto"
                  description="Aparecerás automáticamente como persona que come cuando se planifiquen comidas."
                  checked={form.active}
                  onChange={(v) => updateField("active", v)}
                />

                <Toggle
                  id="su-cancook"
                  label="Puedo cocinar"
                  description="Tu perfil podrá entrar en las asignaciones de cocina."
                  checked={form.canCook}
                  onChange={(v) => updateField("canCook", v)}
                />

                {/* Dinner personal prefs — only show when dinners are available for this plan
                    and for join mode only when the destination household plan could support dinners */}
                {(isCreateMode && canUseDinnersFeature(form.selectedPlan) && form.dinnersEnabled) || false ? (
                  <>
                    <Toggle
                      id="su-dinneractive"
                      label="Contarme también en cenas"
                      description="Si el hogar usa cenas, aparecerás por defecto en esa planificación."
                      checked={form.dinnerActive}
                      onChange={(v) => updateField("dinnerActive", v)}
                    />
                    <Toggle
                      id="su-dinnercancook"
                      label="Puedo cocinar cenas"
                      description="También podrás ser asignado como cocinero en las cenas."
                      checked={form.dinnerCanCook}
                      onChange={(v) => updateField("dinnerCanCook", v)}
                    />
                  </>
                ) : null}
              </section>

              <section className="kitchen-onboarding-section">
                <h3 className="kitchen-onboarding-section-title">Términos legales</h3>
                <div className="consent-check-group">
                  <label className="consent-check-label">
                    <input
                      type="checkbox"
                      checked={form.termsAccepted}
                      onChange={(e) => updateField("termsAccepted", e.target.checked)}
                    />
                    <span>He leído y acepto los{" "}
                    <a href="/terminos" target="_blank" rel="noopener noreferrer">Términos y Condiciones</a>
                    {" "}de uso de Lunchfy.</span>
                  </label>
                  <label className="consent-check-label">
                    <input
                      type="checkbox"
                      checked={form.privacyAccepted}
                      onChange={(e) => updateField("privacyAccepted", e.target.checked)}
                    />
                    <span>He leído y acepto la{" "}
                    <a href="/privacidad" target="_blank" rel="noopener noreferrer">Política de Privacidad</a>
                    {" "}y el tratamiento de mis datos personales.</span>
                  </label>
                </div>
              </section>

              <div className="kitchen-onboarding-footer">
                <button
                  type="button"
                  className="kitchen-button secondary"
                  onClick={goBack}
                  disabled={loading}
                >
                  Volver
                </button>
                <button
                  type="submit"
                  className="kitchen-ui-button kitchen-login-submit"
                  disabled={!canSubmitFinal || loading}
                >
                  {loading ? "Entrando..." : "Entrar en Lunchfy"}
                </button>
              </div>
            </form>
          ) : null}

          <div className="kitchen-auth-footer-actions">
            <button
              type="button"
              className="kitchen-login-link"
              disabled={loginRedirecting}
              onClick={goToLogin}
            >
              Cerrar sesión
            </button>
          </div>

        </Card>
      </div>
    </div>
  );
}
