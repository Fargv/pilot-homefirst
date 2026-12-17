import React, { useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider, ClerkEnabledAuthProvider, isUserAuthenticated, useAuth } from "./kitchen/auth";
import { buildReturnTo, storePostAuthRedirect } from "./kitchen/authRedirect.js";
import { buildApiUrl } from "./kitchen/api.js";
import KitchenLayout from "./kitchen/Layout.jsx";
import RequireAuth from "./kitchen/RequireAuth.jsx";
import { isPublicRoutePath } from "./kitchen/publicRoutes.js";
import AdminLoginPage from "./kitchen/pages/AdminLoginPage.jsx";
import BootstrapPage from "./kitchen/pages/BootstrapPage.jsx";
import ClerkAuthPage from "./kitchen/pages/ClerkAuthPage.jsx";
import ClerkOnboardingPage from "./kitchen/pages/ClerkOnboardingPage.jsx";
import PageSkeleton from "./kitchen/components/PageSkeleton.jsx";

// Main screens are lazy chunks: faster first paint, browser caches each
// route's code independently. Suspense shows PageSkeleton while loading.
const WeekPage = React.lazy(() => import("./kitchen/pages/WeekPage.jsx"));
const DishesPage = React.lazy(() => import("./kitchen/pages/DishesPage.jsx"));
const ShoppingPage = React.lazy(() => import("./kitchen/pages/ShoppingPage.jsx"));
const ShoppingBudgetPage = React.lazy(() => import("./kitchen/pages/ShoppingBudgetPage.jsx"));
const SwapsPage = React.lazy(() => import("./kitchen/pages/SwapsPage.jsx"));
const SettingsPage = React.lazy(() => import("./kitchen/pages/SettingsPage.jsx"));
const UpgradeToProPage = React.lazy(() => import("./kitchen/pages/UpgradeToProPage.jsx"));
const CatalogPage = React.lazy(() => import("./kitchen/pages/CatalogPage.jsx"));
const InviteLandingPage = React.lazy(() => import("./kitchen/pages/InviteLandingPage.jsx"));
const PaymentSuccessPage = React.lazy(() => import("./kitchen/pages/PaymentSuccessPage.jsx"));
const PaymentCancelledPage = React.lazy(() => import("./kitchen/pages/PaymentCancelledPage.jsx"));
const AdminUsersPage = React.lazy(() => import("./kitchen/pages/AdminUsersPage.jsx"));
const AdminPanelPage = React.lazy(() => import("./kitchen/pages/AdminPanelPage.jsx"));
const InterfaceMapPage = React.lazy(() => import("./kitchen/pages/InterfaceMapPage.jsx"));
const AdminForgotPasswordPage = React.lazy(() => import("./kitchen/pages/AdminForgotPasswordPage.jsx"));
const AdminResetPasswordPage = React.lazy(() => import("./kitchen/pages/AdminResetPasswordPage.jsx"));
const TermsPage = React.lazy(() => import("./kitchen/pages/LegalPage.jsx").then((m) => ({ default: m.TermsPage })));
const PrivacyPage = React.lazy(() => import("./kitchen/pages/LegalPage.jsx").then((m) => ({ default: m.PrivacyPage })));
const LandingPage = React.lazy(() => import("./kitchen/pages/LandingPage.jsx"));
import DevEnvironmentBanner from "./components/DevEnvironmentBanner.jsx";
import AppErrorBoundary from "./components/AppErrorBoundary.jsx";
import PwaInstallPrompt from "./kitchen/components/PwaInstallPrompt.jsx";
import { AppLoadingScreen } from "./kitchen/components/WeekPageSkeleton.jsx";
import "./kitchen/kitchen.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./kitchen/queryClient.js";
import { ActiveWeekProvider } from "./kitchen/weekContext.jsx";
import { OnboardingProvider } from "./kitchen/contexts/OnboardingContext.jsx";
import { WeeklyChallengeProvider } from "./kitchen/contexts/WeeklyChallengeContext.jsx";
import { GuidedTourProvider } from "./kitchen/components/tour/GuidedTourProvider.jsx";
import ConsentGate from "./kitchen/components/ConsentGate.jsx";
import { MonetizationProvider } from "./kitchen/monetization.jsx";

const isDevelopmentEnvironment = import.meta.env.VITE_APP_ENV === "development";
const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

function HomeRoute() {
  const { user, loading, onboardingRequired, clerkSignedIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isAuthenticated = isUserAuthenticated(user);
  const needsOnboarding = Boolean(onboardingRequired || user?.onboardingRequired);

  useEffect(() => {
    if (loading) return;
    if ((clerkSignedIn || isAuthenticated) && needsOnboarding) {
      navigate("/onboarding/clerk", { replace: true });
      return;
    }
    if (isAuthenticated) {
      navigate("/kitchen/semana", { replace: true });
      return;
    }
    if (!isPublicRoutePath(location.pathname)) {
      const next = buildReturnTo(location);
      storePostAuthRedirect(next);
      navigate(`/login?next=${encodeURIComponent(next)}`, { replace: true });
    }
    // Signed-out visitors stay on public routes. Unknown/protected paths go to login.
  }, [clerkSignedIn, isAuthenticated, loading, location, navigate, needsOnboarding]);

  if (
    loading
    || isAuthenticated
    || ((clerkSignedIn || isAuthenticated) && needsOnboarding)
    || !isPublicRoutePath(location.pathname)
  ) {
    return (
      <AppLoadingScreen
        title="Cargando Lunchfy"
        subtitle="Estamos preparando tu acceso y recuperando tu planificación."
      />
    );
  }

  return <LandingPage />;
}

function BootstrapRedirect() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const checkBootstrap = async () => {
      try {
        const response = await fetch(buildApiUrl("/api/users/bootstrap-needed"));
        const data = await response.json().catch(() => ({}));
        if (!active || !response.ok) return;
        if (data.needed && location.pathname !== "/bootstrap") {
          navigate("/bootstrap", { replace: true });
        }
        if (!data.needed && location.pathname === "/bootstrap") {
          navigate("/login", { replace: true });
        }
      } catch {
        // Sin bloqueo si el backend no responde.
      }
    };
    checkBootstrap();
    return () => {
      active = false;
    };
  }, [location.pathname, navigate]);

  return null;
}

function AppRoutes() {
  const { user } = useAuth();
  const scope = [user?.id, user?.householdId, user?.activeHouseholdId].join("/");
  React.useLayoutEffect(() => {
    queryClient.clear();
  }, [scope]);
  return (
    <QueryClientProvider client={queryClient}>
    <ActiveWeekProvider key={scope}>
      <OnboardingProvider>
      <WeeklyChallengeProvider>
      <GuidedTourProvider>
      <ConsentGate>
      <DevEnvironmentBanner />
      <PwaInstallPrompt />
      <BootstrapRedirect />
      <React.Suspense fallback={<PageSkeleton />}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/bootstrap" element={<BootstrapPage />} />
        <Route path="/sign-in/*" element={<ClerkAuthPage mode="sign-in" />} />
        <Route path="/signin/*" element={<ClerkAuthPage mode="sign-in" />} />
        <Route path="/kitchen/login" element={<ClerkAuthPage mode="sign-in" />} />
        <Route path="/login/*" element={<ClerkAuthPage mode="sign-in" />} />
        <Route path="/signup/*" element={<ClerkAuthPage mode="sign-up" />} />
        <Route path="/sign-up/*" element={<ClerkAuthPage mode="sign-up" />} />
        <Route path="/auth/clerk" element={<ClerkAuthPage mode="choice" />} />
        <Route path="/auth/clerk/sign-in/*" element={<ClerkAuthPage mode="sign-in" />} />
        <Route path="/auth/clerk/sign-up/*" element={<ClerkAuthPage mode="sign-up" />} />
        <Route path="/auth/clerk/reset-password/*" element={<ClerkAuthPage mode="reset-password" />} />
        <Route path="/auth/clerk/complete" element={<ClerkAuthPage mode="complete" />} />
        <Route
          path="/onboarding/clerk"
          element={(
            <RequireAuth allowOnboarding onboardingOnly loginReturnTo="/kitchen/semana">
              <ClerkOnboardingPage />
            </RequireAuth>
          )}
        />
        <Route path="/terminos" element={<TermsPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacidad" element={<PrivacyPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/invite/:token" element={<InviteLandingPage />} />
        <Route
          path="/kitchen/semana"
          element={(
            <RequireAuth>
              <WeekPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/platos"
          element={(
            <RequireAuth>
              <DishesPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/compra"
          element={(
            <RequireAuth>
              <ShoppingPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/compra/presupuesto"
          element={(
            <RequireAuth>
              <ShoppingBudgetPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/cambios"
          element={(
            <RequireAuth>
              <SwapsPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/configuracion"
          element={(
            <RequireAuth>
              <SettingsPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/upgrade"
          element={(
            <RequireAuth>
              <UpgradeToProPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/kitchen/catalogo"
          element={(
            <RequireAuth>
              <CatalogPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/payments/success"
          element={(
            <RequireAuth>
              <PaymentSuccessPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/payments/cancelled"
          element={(
            <RequireAuth>
              <PaymentCancelledPage />
            </RequireAuth>
          )}
        />
        <Route
          path="/admin/usuarios"
          element={(
            <RequireAuth roles={["admin"]}>
              <AdminUsersPage />
            </RequireAuth>
          )}
        />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin/forgot-password" element={<AdminForgotPasswordPage />} />
        <Route path="/admin/reset-password" element={<AdminResetPasswordPage />} />
        <Route
          path="/admin/interface-map"
          element={<InterfaceMapPage />}
        />
        <Route path="/admin" element={<AdminPanelPage />} />
        <Route path="/admin/architecture" element={<AdminPanelPage />} />
        <Route
          path="/kitchen"
          element={(
            <RequireAuth>
              <KitchenLayout>
                <div className="kitchen-card">Selecciona una sección.</div>
              </KitchenLayout>
            </RequireAuth>
          )}
        />
        <Route path="*" element={<HomeRoute />} />
      </Routes>
      </React.Suspense>
      </ConsentGate>
      </GuidedTourProvider>
      </WeeklyChallengeProvider>
      </OnboardingProvider>
    </ActiveWeekProvider>
    </QueryClientProvider>
  );
}

function AuthBoundary() {
  if (clerkPublishableKey) {
    return (
      <ClerkEnabledAuthProvider>
        <MonetizationProvider>
          <AppRoutes />
        </MonetizationProvider>
      </ClerkEnabledAuthProvider>
    );
  }

  return (
    <AuthProvider>
      <MonetizationProvider>
        <AppRoutes />
      </MonetizationProvider>
    </AuthProvider>
  );
}

export default function App() {
  useEffect(() => {
    document.title = isDevelopmentEnvironment ? "Lunchfy DEV" : "Lunchfy";
  }, []);

  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <AuthBoundary />
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
