import GlassSurface from "../components/ui/GlassSurface.jsx";
import ActionButton from "../components/ui/Button.jsx";
import { useRememberedView } from "../weekContext.jsx";
import { learnReceipt } from "../receiptLearning.js";
import ReceiptReader from "../components/ReceiptReader.jsx";
import { deviceList, syncDeviceList } from "../offlineShopping.js";
import { localDay, mondayOf as normalizeWeekStartInput } from "../utils/calendar.js";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus, CheckCircle, AlertCircle, X } from "lucide-react";
import WeekDatePicker from "../components/ui/WeekDatePicker.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import KitchenLayout from "../Layout.jsx";
import { ApiRequestError, apiRequest } from "../api.js";
import { createSyncedApi, fetchCached, primeCache, queryClient, shoppingQuery } from "../queryClient.js";

// Shopping mutations return the fresh payload (applyPayload primes the cache);
// invalidation covers endpoints that do not return the full list
const apiSync = createSyncedApi([["shopping"]]);
import { useAuth } from "../auth";
import ShareWhatsAppButton from "../components/ShareWhatsAppButton.jsx";
import { buildShoppingShareUrl, normalizeWeekParam } from "../deepLinks.js";
import { isBudgetFeatureUnavailableError } from "../subscription.js";

import { useActiveWeek } from "../weekContext.jsx";
import ModalSheet from "../components/ui/ModalSheet.jsx";
import OriginSelect from "../components/ui/OriginSelect.jsx";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { useOnboarding } from "../contexts/OnboardingContext.jsx";
import { emitOnboardingEvent, ONBOARDING_EVENTS } from "../components/tour/guidedOnboardingEvents.js";
import { useWeeklyChallenge } from "../contexts/WeeklyChallengeContext.jsx";
import PageHeader, { HeaderMore, useNarrowHeader } from "../components/PageHeader.jsx";
import BasicsPopup from "../components/BasicsPopup.jsx";
import { ShoppingPageSkeleton } from "../components/ScreenSkeletons.jsx";
import Skeleton from "../components/ui/Skeleton.jsx";
import {
  applyOptimisticShoppingStatusChange,
  getShoppingItemKey,
  reconcileShoppingPayloadWithPendingMutations
} from "../shoppingOptimisticState.js";
import { filterShoppingItems, getShoppingDaysWithDishes, getShoppingSourceDetails, shoppingQuantity, getVisiblePendingGroups, hasReliableShoppingDays, isManualShoppingItem, toggleShoppingDay } from "../shoppingDays.js";

function RefreshIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M20 12a8 8 0 1 1-2.343-5.657" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M20 4v4h-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function TodayIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect x="3" y="5" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 10h18" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="9.5" y="12.5" width="5" height="4.5" rx="1" fill="currentColor" />
    </svg>
  );
}

function ConfirmIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M5 12.5l4.2 4.2L19 6.9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M6 6l12 12M18 6l-12 12" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function MinusIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M6 12h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function PlusIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M12 6v12M6 12h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function PencilIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M4 20h3.5l10-10-3.5-3.5-10 10V20z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M13.5 6.5l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function EmptyStateIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M4 7.5h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 7.5V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7.5 10.5h9l-.75 7.1a2 2 0 0 1-1.99 1.8H10.24a2 2 0 0 1-1.99-1.8z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function EmptyCheckIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M7 12.5 10.5 16 17.5 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 21a9 9 0 1 0-9-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function EmptyListIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M8 7h10M8 12h10M8 17h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="5" cy="7" r="1" fill="currentColor" />
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="5" cy="17" r="1" fill="currentColor" />
    </svg>
  );
}

function EmptyHistoryIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M12 7.5v5l3 1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.8 12a8.2 8.2 0 1 0 2.4-5.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M3.5 5.7v2.9h2.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DotsIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}

function ChevronSmallIcon({ className, ...props }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className} {...props}>
      <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function addDaysToISO(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return getCurrentWeekStart();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getCurrentWeekStart() {
  return normalizeWeekStartInput(localDay());
}

function formatWeekTitle(iso) {
  if (!iso) return "";
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function formatTripDate(value) {
  if (!value || value === "sin-fecha") return "Sin fecha";
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return date.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function slugColor(slug = "") {
  const normalized = String(slug || "otros");
  const seed = normalized.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const hue = seed % 360;
  return {
    colorBg: `hsl(${hue} 70% 95%)`,
    colorText: `hsl(${hue} 55% 35%)`
  };
}

function itemKey(item) {
  return getShoppingItemKey(item);
}

function normalizeQuery(value = "") {
  return String(value).trim().toLowerCase();
}

function formatWeekLabel(iso) {
  if (!iso) return "";
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return `Semana del ${date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}`;
}


function formatCurrency(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "--";
  return amount.toLocaleString("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function getPendingItemsCount(groups) {
  if (!Array.isArray(groups)) return 0;
  return groups.reduce((acc, group) => acc + (group.items?.length || 0), 0);
}

export default function ShoppingPage() {
  const { user } = useAuth();
  const scope = [user?.id, user?.activeHouseholdId || user?.householdId].join("/");
  return <HouseholdShopping key={scope} user={user} />;
}

function HouseholdShopping({ user }) {
  const narrowHeader = useNarrowHeader();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify: notifyOnboarding } = useOnboarding();
  const { notify: notifyWeekly } = useWeeklyChallenge();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    notifyOnboarding("visit_shopping");
    emitOnboardingEvent(ONBOARDING_EVENTS.SHOPPING_OPENED);
  }, []);

  const { activeWeek: weekStart, setActiveWeek: setWeekStart, shoppingWrites } = useActiveWeek();
  const [tab, setTab] = useRememberedView("shopping", "pending", value => ['pending', 'purchased'].includes(value));
  const [selectedDays, setSelectedDays] = useState(() => new Set());
  const [loadError, setLoadError] = useState("");
  const loadVersion = useRef(0);
  const activeWeekRef = useRef(weekStart);
  const [prefs,setPrefs]=useState({});
  const [readingTicket,setReadingTicket]=useState(false);
  const receiptEvidenceRef=useRef([]);
  const [otherStore,setOtherStore]=useState("");
  const [showAmount,setShowAmount]=useState(false);
  const [stores, setStores] = useState([]);
  const [selectedStoreId, setSelectedStoreId] = useState("");
  const selectedStoreRef = useRef("");
  const [budget, setBudget] = useState(null);
  const [budgetFeatureEnabled, setBudgetFeatureEnabled] = useState(null);
  const [pendingByCategory, setPendingByCategory] = useState(null);
  const [purchasedByStoreDay, setPurchasedByStoreDay] = useState(null);
  const [pendingPurchaseSessions, setPendingPurchaseSessions] = useState([]);
  const [currentPurchaseSession, setCurrentPurchaseSession] = useState(null);
  const [transitioningItemKey, setTransitioningItemKey] = useState(null);
  const [ingredientDetailOpenId, setIngredientDetailOpenId] = useState(null);
  const [recentlyMovedItemKey, setRecentlyMovedItemKey] = useState(null);
  const submittingPurchase=useRef(false);
  const [purchaseConfirmOpen, setPurchaseConfirmOpen] = useState(false);
  const [purchaseConfirmBusy, setPurchaseConfirmBusy] = useState(false);
  const [purchaseConfirmTarget, setPurchaseConfirmTarget] = useState(null);
  const [purchaseConfirmStoreId, setPurchaseConfirmStoreId] = useState("");
  const [purchaseConfirmAmount, setPurchaseConfirmAmount] = useState("");
  const [quickQuery, setQuickQuery] = useState("");
  const [quickSuggestions, setQuickSuggestions] = useState([]);
  const [quickCategories, setQuickCategories] = useState([]);
  const [quickCategoriesLoading, setQuickCategoriesLoading] = useState(false);
  const [quickCategoriesError, setQuickCategoriesError] = useState("");
  const [quickCategoryId, setQuickCategoryId] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickSearching, setQuickSearching] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateName, setQuickCreateName] = useState("");
  const [quickCategorySearch, setQuickCategorySearch] = useState("");
  const [quickCategoryMenuOpen, setQuickCategoryMenuOpen] = useState(false);
  const [quickCategoryMenuPosition, setQuickCategoryMenuPosition] = useState(null);
  const [allPendingSessions, setAllPendingSessions] = useState([]);
  const [sessionsTabBusy, setSessionsTabBusy] = useState(false);
  const [sessionsTabError, setSessionsTabError] = useState("");
  const [editingGroupSessionId, setEditingGroupSessionId] = useState(null);
  const [editingGroupAmount, setEditingGroupAmount] = useState("");
  const [contentSlideClass, setContentSlideClass] = useState("");
  const [basicsPopupOpen, setBasicsPopupOpen] = useState(false);
  const [basicsToast, setBasicsToast] = useState("");
  const basicsToastTimerRef = useRef(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [unmarkAllOpen, setUnmarkAllOpen] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const toastCounterRef = useRef(0);

  const pushToast = useCallback((config) => {
    const id = ++toastCounterRef.current;
    const autoDismiss = config.autoDismiss !== undefined
      ? config.autoDismiss
      : config.actionLabel ? null : 4000;
    setToasts((prev) => [...prev, { id, ...config, autoDismiss }]);
    if (autoDismiss) {
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), autoDismiss);
    }
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushAddedToast = useCallback((name) => {
    pushToast({ type: "success", message: `«${name}» añadido a la lista`, autoDismiss: 3000 });
  }, [pushToast]);
  const overflowMenuRef = useRef(null);
  const weekDirRef = useRef(null);
  const quickInputRef = useRef(null);
  const enterQuery = useRef(null);
  const submitQuickQuery = (matches) => {
    enterQuery.current = null;
    const exact = matches.find(item => normalizeQuery(item.name) === normalizeQuery(quickQuery));
    if (exact) void handleQuickSelect(exact);
    else {
      const other = quickCategories.find(c => c.slug === "otros" || normalizeQuery(c.name) === "otros");
      if (other) void handleQuickCreate(quickQuery, other._id);
      else openQuickCreateModal();
    }
  };
  const quickCategoryFieldRef = useRef(null);
  const quickCategoryMenuRef = useRef(null);
  const pendingSortOrderRef = useRef(null);
  const pendingTabRef = useRef(null);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    return () => {
      window.removeEventListener("offline", update);
      window.removeEventListener("online", update);
    };
  }, []);
  const confirmedList = useRef(null);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceEnabled, setDeviceEnabled] = useState(false);
  const [needsRebuild,setNeedsRebuild] = useState(false);
  const [rebuilding,setRebuilding] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  useEffect(() => {
    deviceList().then(db => setDeviceEnabled(Boolean(db.currentScope()) && db.currentScope() === db.scopeOf(user)))
      .catch(() => setSyncMessage("El almacenamiento local no está disponible."));
  }, [user]);
  const [quantityChanges, setQuantityChanges] = useState([]);
  const pendingStatusMutationsRef = useRef(new Map());
  const categoryInfoByIdRef = useRef(new Map());
  const isDiodGlobalMode = user?.globalRole === "diod" && !user?.activeHouseholdId;
  const isCurrentWeek = weekStart === getCurrentWeekStart();
  const openPurchaseSession = currentPurchaseSession || pendingPurchaseSessions[0] || null;
  const hasOpenPurchase = Boolean(openPurchaseSession?.id && Number(openPurchaseSession?.itemCount || 0) > 0);
  const selectedQuickCategory = useMemo(
    () => quickCategories.find((category) => category._id === quickCategoryId) || null,
    [quickCategories, quickCategoryId]
  );
  const filteredQuickCategories = useMemo(() => {
    const normalizedSearch = normalizeQuery(quickCategorySearch);
    if (!normalizedSearch) return quickCategories;
    return quickCategories.filter((category) => normalizeQuery(category.name).includes(normalizedSearch));
  }, [quickCategories, quickCategorySearch]);

  const loadQuickCategories = useCallback(async () => {
    setQuickCategoriesLoading(true);
    setQuickCategoriesError("");
    try {
      const categoriesData = await apiSync("/api/categories");
      const nextCategories = Array.isArray(categoriesData.categories) ? categoriesData.categories : [];
      setQuickCategories(nextCategories);
      return nextCategories;
    } catch (err) {
      setQuickCategories([]);
      setQuickCategoriesError(err?.message || "No se pudieron cargar las categorías.");
      return [];
    } finally {
      setQuickCategoriesLoading(false);
    }
  }, []);

  const updateVisibleWeek = useCallback((valueOrUpdater) => {
    const nextWeekValue = typeof valueOrUpdater === "function" ? valueOrUpdater(weekStart) : valueOrUpdater;
    const normalizedWeek = normalizeWeekParam(nextWeekValue, weekStart || getCurrentWeekStart());
    if (!normalizedWeek) return;
    if (normalizedWeek !== weekStart) {
      weekDirRef.current = normalizedWeek > weekStart ? "next" : "prev";
    }
    setWeekStart(normalizedWeek);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("week", normalizedWeek);
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, setWeekStart, weekStart]);

  const handleJumpToCurrentWeek = useCallback(() => {
    updateVisibleWeek(getCurrentWeekStart());
  }, [updateVisibleWeek]);

  const openWeeklyBudgetPanel = useCallback(() => {
    if (!budgetFeatureEnabled) {
      navigate("/kitchen/upgrade");
      return;
    }
    const encodedWeek = encodeURIComponent(weekStart || getCurrentWeekStart());
    navigate(`/kitchen/compra/presupuesto?week=${encodedWeek}&origin=shopping&returnWeek=${encodedWeek}`);
  }, [budgetFeatureEnabled, navigate, weekStart]);

  useLayoutEffect(() => {
    activeWeekRef.current = weekStart;
    confirmedList.current = null;
    setPendingByCategory(null);
    setPurchasedByStoreDay(null);
    setLoadError("");
    setSelectedDays(new Set());
    setQuantityChanges([]);
    pendingStatusMutationsRef.current.clear();
    return () => {
      activeWeekRef.current = null;
      loadVersion.current += 1;
    };
  }, [weekStart]);

  const applyPayload = (data) => {
    if (activeWeekRef.current !== weekStart) return;
    const household = user?.activeHouseholdId || user?.householdId;
    if (household && data.list?.householdId && String(data.list.householdId) !== String(household))
      throw new Error("Ha cambiado el hogar activo. Vuelve a abrir la lista.");
    const reconciledData = reconcileShoppingPayloadWithPendingMutations(data, pendingStatusMutationsRef.current);
    primeCache(shoppingQuery(weekStart, user), reconciledData);
    if (data.list) confirmedList.current = data.list;
    if (data.list) deviceList().then(db => db.snapshot(db.scopeOf(user), weekStart, data.list))
      .catch(() => setSyncMessage("No se pudo actualizar la copia local."));
    const nextStores = Array.isArray(reconciledData?.stores) ? reconciledData.stores : [];
    const nextBudgetFeatureEnabled = reconciledData?.featureAvailability?.budget !== false;
    const nextBudget = nextBudgetFeatureEnabled ? {
      monthlyBudget: Number(reconciledData?.budget?.monthlyBudget) || 0,
      cycleStartDay: Number(reconciledData?.budget?.cycleStartDay) || 1,
      weeklyBudget: Number(reconciledData?.budget?.weeklyBudget) || 0,
      spent: Number(reconciledData?.budget?.spent) || 0,
      available: Number.isFinite(Number(reconciledData?.budget?.available)) ? Number(reconciledData.budget.available) : 0
    } : null;
    const normalizedPendingPurchaseSessions = Array.isArray(reconciledData?.pendingPurchaseSessions)
      ? reconciledData.pendingPurchaseSessions.map((session) => ({
          ...session,
          itemCount: Number(session?.itemCount) || 0
        }))
      : [];
    const nextCurrentPurchaseSession = nextBudgetFeatureEnabled && reconciledData?.currentPurchaseSession && typeof reconciledData.currentPurchaseSession === "object"
      ? {
          ...reconciledData.currentPurchaseSession,
          itemCount: Number(reconciledData.currentPurchaseSession.itemCount) || 0
        }
      : null;
    const nextPendingByCategory = Array.isArray(reconciledData?.pendingByCategory) ? reconciledData.pendingByCategory : [];
    const nextPurchasedByStoreDay = Array.isArray(reconciledData?.purchasedByStoreDay) ? reconciledData.purchasedByStoreDay : [];

    for (const group of nextPendingByCategory) {
      if (group?.categoryId && group?.categoryInfo) {
        categoryInfoByIdRef.current.set(String(group.categoryId), group.categoryInfo);
      }
    }

    const preferences=reconciledData?.receiptPreferences || {};
    const recent=preferences.recent || [];
    setPrefs(preferences);
    const rank=store=>recent.includes(store._id)?recent.indexOf(store._id):recent.length;
    setNeedsRebuild(Boolean(reconciledData?.needsRebuild));
    setStores([...nextStores].sort((a,b)=>rank(a)-rank(b)));
    setBudgetFeatureEnabled(nextBudgetFeatureEnabled);
    setBudget(nextBudget);
    setPendingByCategory(nextPendingByCategory);
    setPurchasedByStoreDay(nextPurchasedByStoreDay);
    setPendingPurchaseSessions(nextBudgetFeatureEnabled ? normalizedPendingPurchaseSessions : []);
    setCurrentPurchaseSession(nextCurrentPurchaseSession);

    // Trigger week-change slide animation
    if (weekDirRef.current) {
      setContentSlideClass(weekDirRef.current === "next" ? "slide-from-right" : "slide-from-left");
      weekDirRef.current = null;
    }

  };

  const handleBudgetFeatureUnavailable = (message = "Mejora tu plan para usar los presupuestos.") => {
    setBudgetFeatureEnabled(false);
    setBudget(null);
    setPendingPurchaseSessions([]);
    setCurrentPurchaseSession(null);
    setPurchaseConfirmOpen(false);
    setPurchaseConfirmTarget(null);
    setPurchaseConfirmStoreId("");
    setPurchaseConfirmAmount("");
    pushToast({ type: "error", message });
  };

  const logShoppingApiError = (context, endpoint, err) => {
    if (err instanceof ApiRequestError) {
      console.error(`[shopping] ${context} failed`, {
        endpoint,
        status: err.status,
        body: err.body,
        message: err.message
      });
      return;
    }
    console.error(`[shopping] ${context} failed`, { endpoint, message: err?.message || err });
  };

  const loadList = async ({ silent = false } = {}) => {
    if (isDiodGlobalMode) return;
    const version = ++loadVersion.current;
    if (!silent) setLoadError("");
    try {
      await shoppingWrites.drain();
      if (version !== loadVersion.current) return;
      try {
        const message = await syncDeviceList(user);
        if (message) {
          setSyncMessage(message);
          await queryClient.cancelQueries({ queryKey: shoppingQuery(weekStart, user).queryKey });
        }
      } catch (error) {
        setSyncMessage(error.message || "Hay cambios sin sincronizar.");
      }
      if (version !== loadVersion.current || activeWeekRef.current !== weekStart) return;
      const data = await fetchCached(shoppingQuery(weekStart, user));
      if (version !== loadVersion.current) return;
      setLoadError("");
      applyPayload(data);

    } catch (err) {
      if (version !== loadVersion.current) return;
      logShoppingApiError("loadList", `/api/kitchen/shopping/${weekStart}`, err);
      const message = err.message || "No se pudo cargar la lista.";
      if (silent) pushToast({ type: "error", message });
      else setLoadError(message);
    }
  };

  useEffect(() => {
    void loadList();
    const refresh = () => { if (!document.hidden && navigator.onLine) void loadList({ silent: true }); };
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [weekStart, isDiodGlobalMode]);

  useEffect(() => {
    const requestedWeek = normalizeWeekParam(searchParams.get("week"), "");
    if (!requestedWeek || requestedWeek === weekStart) return;
    setWeekStart(requestedWeek);
  }, [searchParams, setWeekStart, weekStart]);

  useEffect(() => {
    if (!recentlyMovedItemKey) return undefined;
    const timer = setTimeout(() => setRecentlyMovedItemKey(null), 650);
    return () => clearTimeout(timer);
  }, [recentlyMovedItemKey]);

  useEffect(() => {
    void loadQuickCategories();
  }, [loadQuickCategories]);

  useEffect(() => {
    const onCatalogInvalidated = async () => {
      await loadQuickCategories();
    };
    window.addEventListener("kitchen:catalog-invalidated", onCatalogInvalidated);
    return () => window.removeEventListener("kitchen:catalog-invalidated", onCatalogInvalidated);
  }, [loadQuickCategories]);

  useEffect(() => {
    if (!quickCreateOpen || !quickCategoryMenuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (quickCategoryFieldRef.current?.contains(event.target)) return;
      if (quickCategoryMenuRef.current?.contains(event.target)) return;
      setQuickCategoryMenuOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [quickCreateOpen, quickCategoryMenuOpen]);

  useEffect(() => {
    if (!overflowMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (overflowMenuRef.current?.contains(event.target)) return;
      setOverflowMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [overflowMenuOpen]);


  const updateQuickCategoryMenuPosition = useCallback(() => {
    const field = quickCategoryFieldRef.current;
    if (!field) return;
    const rect = field.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const spaceBelow = viewportHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > spaceBelow;
    const menuHeight = Math.min(240, Math.max(160, openUpward ? rect.top - 16 : viewportHeight - rect.bottom - 16));

    setQuickCategoryMenuPosition({
      left: rect.left,
      width: rect.width,
      top: openUpward ? "auto" : rect.bottom + 8,
      bottom: openUpward ? viewportHeight - rect.top + 8 : "auto",
      maxHeight: menuHeight,
      placement: openUpward ? "top" : "bottom"
    });
  }, []);

  useLayoutEffect(() => {
    if (!quickCreateOpen || !quickCategoryMenuOpen) return undefined;

    updateQuickCategoryMenuPosition();
    const handleReposition = () => updateQuickCategoryMenuPosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [filteredQuickCategories.length, quickCategoryMenuOpen, quickCreateOpen, updateQuickCategoryMenuPosition]);

  useEffect(() => {
    if (!quickQuery.trim()) {
      setQuickSearching(false);
      setQuickSuggestions([]);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setQuickSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiSync(`/api/kitchenIngredients?q=${encodeURIComponent(quickQuery)}&limit=20`, { signal: controller.signal });
        if (!active) return;
        const matches = [...new Map((data.ingredients || []).map(item => [normalizeQuery(item.name), item])).values()];
        setQuickSuggestions(matches);
        if (enterQuery.current === quickQuery) submitQuickQuery(matches);
      } catch {
        if (!active) return;
        setQuickSuggestions([]);
        if (enterQuery.current === quickQuery) {
          enterQuery.current = null;
          pushToast({ type: "error", message: "No pudimos buscar el producto. Vuelve a intentarlo." });
        }
      } finally {
        if (active) setQuickSearching(false);
      }
    }, 200);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [quickQuery]);

  const openPurchaseConfirmModal = (session) => {
    if (!session?.id) return;
    receiptEvidenceRef.current=[];
    setOtherStore("");
    setReadingTicket(false);
    setShowAmount(Boolean(session.amount));
    setPurchaseConfirmTarget(session);
    setPurchaseConfirmStoreId(session.storeId || selectedStoreRef.current || prefs.recent?.[0] || "");
    setPurchaseConfirmAmount(session.amount ? String(session.amount) : "");
    setPurchaseConfirmOpen(true);
  };

  const closePurchaseConfirm = () => {
    if (purchaseConfirmBusy) return;
    receiptEvidenceRef.current=[];
    setPurchaseConfirmOpen(false); setReadingTicket(false); setPurchaseConfirmTarget(null);
  };
  const purchaseDialogRef = useDialogFocus(purchaseConfirmOpen, closePurchaseConfirm);

  const addIngredientToList = async (ingredientId, categoryId) => {
    const data = await apiSync(`/api/kitchen/shopping/${weekStart}/items`, {
      method: "POST",
      body: JSON.stringify({ ingredientId, categoryId: categoryId || null, storeId: selectedStoreRef.current || null })
    });
    applyPayload(data);
  };

  const createHouseholdIngredient = async (name, categoryId) => {
    const data = await apiSync("/api/kitchenIngredients", {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        categoryId,
        scope: "household",
        householdId: user?.activeHouseholdId || null
      })
    });
    return data.ingredient || null;
  };

  const handleQuickSelect = async (ingredient) => {
    if (!ingredient?._id || quickBusy) return;
    setQuickBusy(true);
    try {
      await addIngredientToList(ingredient._id, ingredient.categoryId?._id || ingredient.categoryId || quickCategoryId || null);
      setQuickQuery("");
      setQuickSuggestions([]);
      setQuickCategoryId("");
      quickInputRef.current?.focus();
      pushAddedToast(ingredient.name);
      notifyWeekly("manual_item_added");
    } catch (err) {
      pushToast({ type: "error", message: err.message || "No se pudo añadir el ingrediente a la lista." });
    } finally {
      setQuickBusy(false);
    }
  };

  const openQuickCreateModal = () => {
    const trimmedName = quickQuery.trim();
    if (!trimmedName || quickBusy) return;
    setQuickCreateName(trimmedName);
    setQuickQuery("");
    setQuickSuggestions([]);
    setQuickCategoryId("");
    setQuickCategorySearch("");
    setQuickCategoryMenuOpen(false);
    setQuickCreateOpen(true);
    if (!quickCategories.length && !quickCategoriesLoading) {
      void loadQuickCategories();
    }
  };

  const closeQuickCreateModal = () => {
    if (quickBusy) return;
    setQuickCreateOpen(false);
    setQuickCategoryId("");
    setQuickCategorySearch("");
    setQuickCategoryMenuOpen(false);
  };

  const handleQuickCreate = async (quickCreateName, quickCategoryId) => {
    if (!quickCreateName.trim() || !quickCategoryId || quickBusy) return;
    setQuickBusy(true);
    try {
      const ingredient = await createHouseholdIngredient(quickCreateName, quickCategoryId);
      if (!ingredient?._id) throw new Error("No se pudo crear el ingrediente.");
      await addIngredientToList(ingredient._id, quickCategoryId);
      setQuickQuery("");
      setQuickSuggestions([]);
      setQuickCreateName("");
      setQuickCategoryId("");
      setQuickCategorySearch("");
      setQuickCategoryMenuOpen(false);
      setQuickCreateOpen(false);
      quickInputRef.current?.focus();
      pushAddedToast(ingredient.name);
      notifyWeekly("manual_item_added");
    } catch (err) {
      pushToast({ type: "error", message: err.message || "No se pudo crear y añadir el ingrediente." });
    } finally {
      setQuickBusy(false);
    }
  };

  const removeItem = async (item) => {
    if (!item?.itemId) {
      pushToast({ type: "error", message: "No se pudo eliminar: falta identificador del item." });
      return;
    }
    try {
      const data = await apiSync(`/api/kitchen/shopping/${weekStart}/items/${item.itemId}`, { method: "DELETE" });
      applyPayload(data);
      if (data?.undoSnapshot) {
        const undoSnapshot = data.undoSnapshot;
        const undoVersion = data.undoVersion;
        pushToast({
          type: "success",
          message: `«${item.displayName}» eliminado`,
          actionLabel: "Deshacer",
          autoDismiss: 8000,
          onAction: async () => {
            try {
              const restored = await apiSync(`/api/kitchen/shopping/${weekStart}/items/${item.itemId}/undo-delete`, {
                method: "POST",
                body: JSON.stringify({ snapshot: undoSnapshot, expectedVersion: undoVersion })
              });
              if (activeWeekRef.current === weekStart) applyPayload(restored);
            } catch (undoError) {
              pushToast({ type: "error", message: undoError.message || "No se pudo restaurar el producto." });
            }
          }
        });
      }
    } catch (err) {
      pushToast({ type: "error", message: err.message || "No se pudo eliminar el item." });
    }
  };

  const visibleCount = item => quantityChanges.reduce((n, change) =>
    change.id === item.itemId ? n + change.delta : n, Number(item.occurrences) || 1);

  const adjustItemOccurrences = async (item, delta) => {
    if (!item?.itemId || ![1, -1].includes(delta) || visibleCount(item) < 1) return;
    const change = { id: item.itemId, delta };
    setQuantityChanges(old => [...old, change]);
    try {
      const data = await shoppingWrites(() => apiSync(`/api/kitchen/shopping/${weekStart}/items/${item.itemId}/occurrences`, {
        method: "PUT", body: JSON.stringify({ delta })
      }));
      if (data && activeWeekRef.current === weekStart) applyPayload(data);
    } catch (err) {
      if (activeWeekRef.current !== weekStart) return;
      pushToast({ type: "error", message: err.message || "No se pudo actualizar la cantidad." });
      void loadList({ silent: true });
    } finally {
      if (activeWeekRef.current === weekStart) setQuantityChanges(old => old.filter(c => c !== change));
    }
  };


  const setItemStatus = async (item, status) => {
    if (isDiodGlobalMode) return;
    const key = itemKey(item);
    if (pendingStatusMutationsRef.current.has(key)) return;
    const queryKey = shoppingQuery(weekStart, user).queryKey;
    const selectedStore = stores.find((store) => String(store._id) === String(selectedStoreRef.current || ""));
    const fallbackCategoryInfo = item.categoryInfo || (item.categoryId ? categoryInfoByIdRef.current.get(String(item.categoryId)) : null);
    const optimisticMutation = {
      item,
      status,
      storeId: status === "purchased" ? selectedStoreRef.current || null : null,
      storeName: selectedStore?.name || null,
      purchasedAt: new Date().toISOString(),
      fallbackCategoryInfo
    };
    const previousPending = pendingByCategory;
    const previousPurchased = purchasedByStoreDay;
    const previousCache = queryClient.getQueryData(queryKey);

    pendingStatusMutationsRef.current.set(key, optimisticMutation);
    setTransitioningItemKey(key);
    if (status === "purchased" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const row = Array.from(document.querySelectorAll("[data-shopping-row]")).find(node => node.dataset.shoppingRow === key);
      if (row && row.animate) {
        const bounds = row.getBoundingClientRect();
        const ghost = row.cloneNode(true);
        ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
        ghost.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
        Object.assign(ghost.style, { position: "fixed", left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px`, zIndex: 50, pointerEvents: "none", background: "var(--surface)" });
        document.body.append(ghost);
        const motion = ghost.animate([{ opacity: 1, transform: "translateX(0) scale(1)" }, { opacity: 0, transform: "translateX(14px) scale(.97)" }], { duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" });
        motion.finished.then(() => ghost.remove(), () => ghost.remove());
      }
    }



    // Optimistic state updates the grouped lists and cache before the request resolves.
    try {
      void queryClient.cancelQueries({ queryKey });
      const optimisticGroups = applyOptimisticShoppingStatusChange({
        pendingByCategory: previousPending,
        purchasedByStoreDay: previousPurchased
      }, optimisticMutation);

      setPendingByCategory(optimisticGroups.pendingByCategory);
      setPurchasedByStoreDay(optimisticGroups.purchasedByStoreDay);
      setRecentlyMovedItemKey(key);
      queryClient.setQueryData(queryKey, (current) => ({
        ...(current || previousCache || {}),
        pendingByCategory: optimisticGroups.pendingByCategory,
        purchasedByStoreDay: optimisticGroups.purchasedByStoreDay
      }));

      const data = await shoppingWrites(() => apiRequest(`/api/kitchen/shopping/${weekStart}/item`, {
        method: "PUT",
        body: JSON.stringify({
          itemId: item.itemId,
          canonicalName: item.canonicalName,
          ingredientId: item.ingredientId,
          status,
          storeId: optimisticMutation.storeId
        })
      }));
      if (activeWeekRef.current !== weekStart || !data) {
        void queryClient.invalidateQueries({ queryKey });
        return;
      }
      pendingStatusMutationsRef.current.delete(key);
      applyPayload(data);
      if (status === "purchased") {
        notifyOnboarding("mark_purchased");
        notifyWeekly("item_purchased", { itemKey: key });
        emitOnboardingEvent(ONBOARDING_EVENTS.ITEM_MARKED_BOUGHT);
        const remaining = Array.isArray(data.pendingByCategory)
          ? getPendingItemsCount(data.pendingByCategory)
          : null;
        if (remaining === 0) {
          notifyWeekly("shopping_list_completed");
        }
      }
    } catch (err) {
      await queryClient.invalidateQueries({ queryKey });
      if (activeWeekRef.current !== weekStart) return;
      pendingStatusMutationsRef.current.delete(key);
      await loadList({ silent: false });
      logShoppingApiError("setItemStatus", `/api/kitchen/shopping/${weekStart}/item`, err);
      pushToast({type:"error",message:err.message || "No se pudo actualizar.",actionLabel:"Reintentar",onAction:()=>{
        if (activeWeekRef.current===weekStart) void setItemStatus(item,status);
      }});
    } finally {
      setTransitioningItemKey((current) => current === key ? null : current);
    }
  };

  const updatePurchasedItemStore = async (item, storeId) => {
    try {
      const data = await apiSync(`/api/kitchen/shopping/${weekStart}/item/store`, {
        method: "PUT",
        body: JSON.stringify({ itemId: item.itemId, canonicalName: item.canonicalName, ingredientId: item.ingredientId, storeId: storeId || null })
      });
      applyPayload(data);
    } catch (err) {
      logShoppingApiError("updatePurchasedItemStore", `/api/kitchen/shopping/${weekStart}/item/store`, err);
      pushToast({ type: "error", message: err.message || "No se pudo cambiar el supermercado." });
    }
  };

  const saveGroupAmount = async (group) => {
    if (!group.purchaseSessionId) return;
    try {
      await apiSync(`/api/kitchen/shopping/purchase-sessions/${group.purchaseSessionId}/amount`, {
        method: "PUT",
        body: JSON.stringify({ amount: editingGroupAmount })
      });
      setEditingGroupSessionId(null);
      await loadList({ silent: true });
    } catch (err) {
      pushToast({ type: "error", message: err.message || "No se pudo actualizar el importe." });
    }
  };

  const updateGroupStore = async (group, newStoreId) => {
    try {
      const data = await apiSync(`/api/kitchen/shopping/${weekStart}/purchased/group-store`, {
        method: "PUT",
        body: JSON.stringify({ purchasedDate: group.purchasedDate, sessionId:group.purchaseSessionId, previousStoreId:group.storeId, storeId: newStoreId || null })
      });
      applyPayload(data);
    } catch (err) {
      logShoppingApiError("updateGroupStore", `/api/kitchen/shopping/${weekStart}/purchased/group-store`, err);
      pushToast({ type: "error", message: err.message || "No se pudo cambiar el supermercado." });
    }
  };

  const setAllItemsStatus = async (status) => {
    try {
      const data = await apiSync(`/api/kitchen/shopping/${weekStart}/items/status`, {
        method: "PUT",
        body: JSON.stringify({
          status,
          storeId: status === "purchased" ? selectedStoreId || null : null
        })
      });
      applyPayload(data);
      if (status === "purchased") {
        // Fire challenge trigger when "mark all" leaves the list fully purchased
        const remainingAfter = getPendingItemsCount(data.pendingByCategory || []);
        if (data.updated && remainingAfter === 0) {
          notifyWeekly("shopping_list_completed");
        }
      } else {
      }
    } catch (err) {
      logShoppingApiError("setAllItemsStatus", `/api/kitchen/shopping/${weekStart}/items/status`, err);
      pushToast({ type: "error", message: err.message || "No se pudo actualizar en bloque." });
    }
  };

  const createStoreFromDropdown = async () => {
    const name = window.prompt("Nombre del supermercado");
    if (!name || !name.trim()) return;
    try {
      await apiSync("/api/kitchen/shopping/stores", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() })
      });
      await loadList({ silent: true });
    } catch (err) {
      logShoppingApiError("createStoreFromDropdown", "/api/kitchen/shopping/stores", err);
      pushToast({ type: "error", message: err.message || "No se pudo crear el supermercado." });
    }
  };

  const completePendingPurchase = async () => {
    if (purchaseConfirmBusy || submittingPurchase.current || readingTicket) return;
    submittingPurchase.current=true;
    setPurchaseConfirmBusy(true);
    try {
      const target=purchaseConfirmTarget?.id;
      if (!target) throw Error("No hay una compra abierta.");
      let storeId=purchaseConfirmStoreId;
      if (storeId==="other") {
        if(!otherStore.trim())throw Error("Escribe el nombre del supermercado.");
        const created=await apiSync("/api/kitchen/shopping/stores",{method:"POST",body:JSON.stringify({name:otherStore.trim()})});
        storeId=created.store._id;
        setStores(current=>current.some(s=>s._id===storeId) ? current : [...current,created.store]);
        setPurchaseConfirmStoreId(storeId);
      }
      await apiSync("/api/kitchen/shopping/purchase-sessions/"+target+"/complete", {
        method:"POST", body:JSON.stringify({storeId:storeId||null,
          amount:!purchaseConfirmAmount.trim()?null:purchaseConfirmAmount})
      });
      learnReceipt(receiptEvidenceRef.current, purchaseConfirmStoreId==="other"?otherStore:stores.find(s=>s._id===storeId)?.name, purchaseConfirmAmount);
      receiptEvidenceRef.current=[];
      setReadingTicket(false);setOtherStore("");setShowAmount(false);
      await loadList({ silent: true });
      setAllPendingSessions(current=>current.filter(session=>session.id!==target));
      setPurchaseConfirmOpen(false);
      setPurchaseConfirmTarget(null);
      // Weekly challenge: purchase finalized with store + amount
      if (storeId && purchaseConfirmAmount) {
        notifyWeekly("purchase_finalized", {
          storeId,
          amount: purchaseConfirmAmount
        });
      }
      setPurchaseConfirmStoreId("");
      setPurchaseConfirmAmount("");
      setSyncMessage(purchaseConfirmAmount ? "Compra guardada." : "Compra cerrada sin importe.");
    } catch (err) {
      if (isBudgetFeatureUnavailableError(err)) {
        handleBudgetFeatureUnavailable();
        return;
      }
      pushToast({ type: "error", message: err.message || "No se pudo guardar la compra." });
    } finally {
      submittingPurchase.current=false;
      setPurchaseConfirmBusy(false);
    }
  };

  const pendingCount = useMemo(() => {
    if (!Array.isArray(pendingByCategory)) return null;
    return getPendingItemsCount(pendingByCategory);
  }, [pendingByCategory]);

  useEffect(() => {
    if (tab !== "sessions" || !budgetFeatureEnabled) return;
    let active = true;
    setSessionsTabBusy(true);
    setSessionsTabError("");
    apiRequest("/api/kitchen/shopping/purchase-sessions/pending")
      .then((data) => {
        if (!active) return;
        setAllPendingSessions(Array.isArray(data?.sessions) ? data.sessions : []);
      })
      .catch((err) => {
        if (!active) return;
        if (isBudgetFeatureUnavailableError(err)) {
          setSessionsTabError("Esta función requiere el plan PRO.");
          return;
        }
        setSessionsTabError(err.message || "No se pudieron cargar las compras pendientes.");
      })
      .finally(() => {
        if (active) setSessionsTabBusy(false);
      });
    return () => { active = false; };
  }, [tab, budgetFeatureEnabled]);

  const purchasedCount = useMemo(() => {
    if (!Array.isArray(purchasedByStoreDay)) return null;
    return purchasedByStoreDay.reduce((acc, group) => acc + (group.items?.length || 0), 0);
  }, [purchasedByStoreDay]);
  const allShoppingItems = useMemo(() => [
    ...(pendingByCategory || []).flatMap((group) => group.items || []),
    ...(purchasedByStoreDay || []).flatMap((group) => group.items || [])
  ], [pendingByCategory, purchasedByStoreDay]);
  const shoppingDaysWithDishes = useMemo(() => getShoppingDaysWithDishes(allShoppingItems, weekStart), [allShoppingItems, weekStart]);
  const visiblePendingGroups = useMemo(() => {
    return getVisiblePendingGroups(pendingByCategory, selectedDays, weekStart);
  }, [pendingByCategory, selectedDays, weekStart]);
  useEffect(() => {
    if (purchaseConfirmOpen && purchaseConfirmTarget?.id===currentPurchaseSession?.id) {
      setPurchaseConfirmTarget(currentPurchaseSession);
    }
    if (tab !== "sessions" && !currentPurchaseSession && !pendingPurchaseSessions.length) {
      setReadingTicket(false);
      setPurchaseConfirmOpen(false);
      setPurchaseConfirmTarget(null);
    }
  }, [pendingCount, budgetFeatureEnabled, currentPurchaseSession?.id,currentPurchaseSession?.itemCount]);
  useEffect(()=>{
    receiptEvidenceRef.current=[];
    setReadingTicket(false);setOtherStore("");setShowAmount(false);
    setPurchaseConfirmOpen(false);setPurchaseConfirmTarget(null);setPurchaseConfirmAmount("");
  },[weekStart,user?.activeHouseholdId]);
  const reviewReceipt=({store,amount})=>{
    setShowAmount(true);
    setPurchaseConfirmAmount(amount);
    const match=stores.find(option=>normalizeQuery(option.name)===normalizeQuery(store));
    setPurchaseConfirmStoreId(match?._id || (store?"other":""));
    setOtherStore(store);
  };
  const visiblePurchasedGroups = useMemo(() => (purchasedByStoreDay || []).map((group) => ({
    ...group,
    items: filterShoppingItems(group.items, selectedDays, weekStart)
  })).filter((group) => group.items.length), [purchasedByStoreDay, selectedDays, weekStart]);
  const hasExactSuggestion = Array.isArray(quickSuggestions) && quickSuggestions.some((item) => normalizeQuery(item?.name) === normalizeQuery(quickQuery));
  const currentPendingCanonicals = useMemo(() => {
    if (!Array.isArray(pendingByCategory)) return new Set();
    const set = new Set();
    for (const group of pendingByCategory) {
      for (const item of (group.items || [])) {
        if (item.canonicalName) set.add(String(item.canonicalName).toLowerCase());
      }
    }
    return set;
  }, [pendingByCategory]);
  const currentPendingIngredientIds = useMemo(() => {
    if (!Array.isArray(pendingByCategory)) return new Set();
    const set = new Set();
    for (const group of pendingByCategory) {
      for (const item of (group.items || [])) {
        if (item.ingredientId) set.add(String(item.ingredientId));
      }
    }
    return set;
  }, [pendingByCategory]);

  // Stable sort: computes order once per tab session (frozen in ref), so marking items
  // never causes card reordering. Order resets only when the tab changes.
  const stablePendingByCategory = useMemo(() => {
    if (!Array.isArray(pendingByCategory) || pendingByCategory.length === 0) {
      return pendingByCategory;
    }
    if (pendingTabRef.current !== tab) {
      pendingSortOrderRef.current = null;
      pendingTabRef.current = tab;
    }
    if (!pendingSortOrderRef.current) {
      pendingSortOrderRef.current = [...pendingByCategory]
        .sort((a, b) => (b.items?.length || 0) - (a.items?.length || 0))
        .map((g) => g.categoryId || g.categoryInfo?.slug || g.categoryInfo?.name);
    }
    const orderMap = new Map(pendingSortOrderRef.current.map((k, i) => [k, i]));
    return [...pendingByCategory].sort((a, b) => {
      const ka = a.categoryId || a.categoryInfo?.slug || a.categoryInfo?.name;
      const kb = b.categoryId || b.categoryInfo?.slug || b.categoryInfo?.name;
      return (orderMap.get(ka) ?? 999) - (orderMap.get(kb) ?? 999);
    });
  }, [pendingByCategory, tab]);

  if (isDiodGlobalMode) {
    return (
      <KitchenLayout>
        <div className="kitchen-card">Selecciona un hogar activo para ver su lista de la compra.</div>
      </KitchenLayout>
    );
  }

  const isInitialShoppingLoading =
    (tab === "pending" && !Array.isArray(pendingByCategory)) ||
    (tab === "purchased" && !Array.isArray(purchasedByStoreDay));

  if (loadError) {
    return <KitchenLayout>
      <PageHeader title="Lista de la compra" />
      <section className="kitchen-card" role="alert">
        <p>{loadError}</p>
        <ActionButton keepLayout variant="primary" type="submit" className="kitchen-button" onClick={() => loadList()}>Reintentar</ActionButton>
      </section>
    </KitchenLayout>;
  }
  if (isInitialShoppingLoading) {
    return (
      <KitchenLayout>
        <ShoppingPageSkeleton />
      </KitchenLayout>
    );
  }

  const currentMonday = normalizeWeekStartInput(localDay());
  const addRow = (
    <div className="shopping-add-inline">
      <div className="shopping-add-wrapper" role="region" aria-label="Añadir ingrediente">
        {narrowHeader && <Plus size={16} aria-hidden="true" />}
        <input
          ref={quickInputRef}
          className="kitchen-input shopping-add-input"
          value={quickQuery}
          onChange={(event) => {
            enterQuery.current = null;
            setQuickSearching(Boolean(event.target.value.trim()));
            setQuickQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || event.repeat) return;
            event.preventDefault();
            if (!quickQuery.trim() || quickBusy) return;
            if (quickSearching) enterQuery.current = quickQuery;
            else submitQuickQuery(quickSuggestions);
          }}
          aria-label="Añadir producto a la lista"
          placeholder={narrowHeader ? "Añadir un producto" : "Añadir producto"}
        />
        {!quickCreateOpen && quickQuery ? (
          <div className="shopping-quick-suggestions">
            {quickSearching ? <div className="kitchen-muted">Buscando...</div> : null}
            {!quickSearching ? quickSuggestions.slice(0, 8).map((item) => (
              <button key={item._id} type="button" className="kitchen-suggestion" onClick={() => handleQuickSelect(item)} disabled={quickBusy}>
                <span className="kitchen-suggestion-name">{item.name}</span>
              </button>
            )) : null}
            {!quickSearching && !hasExactSuggestion && quickQuery.trim() ? (
              <ActionButton keepLayout variant="secondary" className="kitchen-button ghost shopping-quick-create" type="button" onClick={openQuickCreateModal} disabled={quickBusy}>
                Crear "{quickQuery.trim()}"
              </ActionButton>
            ) : null}
          </div>
        ) : null}
      </div>
      <ActionButton keepLayout variant="tint"
        type="button"
        className="kitchen-button shopping-basics-btn-inline"
        onClick={() => setBasicsPopupOpen(true)}
        aria-label="Añadir básicos de compra"
      >
        <Plus size={14} />
        Básicos
      </ActionButton>
    </div>
  );

  return (
    <KitchenLayout>
      <PageHeader
        title={narrowHeader ? "Lista de la compra" : "Lista"}
        footer={narrowHeader ? addRow : null}
        primaryAction={
          <WeekDatePicker
            weekCaption={narrowHeader ? (weekStart === currentMonday ? "Semana actual" : weekStart > currentMonday ? "Semana siguiente" : "Semana anterior") : undefined}
            selectedWeek={weekStart}
            onWeekChange={updateVisibleWeek}
            className="kitchen-week-header-navigator"
          />
        }
        secondaryRight={
          <HeaderMore>
            <ShareWhatsAppButton
              iconOnly
              size={18}
              className="shopping-header-wa-btn hdr-wa-btn"
              buttonLabel="Compartir lista de la compra"
              items={[
                {
                  id: "shopping-list",
                  label: "Compartir esta lista",
                  description: "Comparte la lista de la compra de esta semana con acceso protegido.",
                  url: buildShoppingShareUrl(weekStart),
                  message: `Aquí tienes la lista de la compra en Lunchfy: ${buildShoppingShareUrl(weekStart)}`
                }
              ]}
            />
          </HeaderMore>
        }
        secondaryLeft={
          <GlassSurface className="phdr-seg-group shopping-tabs-compact glass-segment" role="tablist" aria-label="Estado de la compra">
            <button
              className={`phdr-seg${tab === "pending" ? " is-active" : ""}`}
              role="tab"
              aria-selected={tab === "pending"}
              onClick={() => setTab("pending")}
            >
              {narrowHeader ? "Por comprar" : "Pendiente"}
              {pendingCount !== null && (narrowHeader || pendingCount > 0) ? (
                <span className="phdr-seg-badge">{pendingCount}</span>
              ) : null}
            </button>
            <button
              className={`phdr-seg${tab === "purchased" ? " is-active" : ""}`}
              role="tab"
              aria-selected={tab === "purchased"}
              onClick={() => setTab("purchased")}
            >
              Comprado
              {purchasedCount !== null && (narrowHeader || purchasedCount > 0) ? (
                <span className="phdr-seg-badge">{purchasedCount}</span>
              ) : null}
            </button>
          </GlassSurface>
        }
        className="shopping-header-card"
      />
      <div className="shopping-context">
        {offline && <p role="status">Sin conexión. {deviceEnabled
          ? <a href={"/compra-offline.html?week=" + weekStart}>Seguir comprando en la copia local</a>
          : "Vuelve a conectarte para modificar la lista."}</p>}
        {needsRebuild && <div role="alert" className="kitchen-alert error">
          El menú cambió y la lista puede estar desactualizada.
          <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" disabled={offline || rebuilding}
            onClick={async ()=>{
              setRebuilding(true);
              try {
                const data=await shoppingWrites(()=>apiSync("/api/kitchen/shopping/"+weekStart+"/rebuild",{method:"POST"}));
                if (data && activeWeekRef.current===weekStart) applyPayload(data);
              } catch (error) {
                if (activeWeekRef.current===weekStart) pushToast({type:"error",message:error.message || "No se pudo actualizar la lista."});
              } finally {setRebuilding(false);}
            }}>{rebuilding ? "Actualizando…" : "Actualizar lista"}</ActionButton>
        </div>}
        {syncMessage && <p role="status">{syncMessage}</p>}
        {!narrowHeader && tab !== "sessions" && (shoppingDaysWithDishes.length > 0 || selectedDays.size > 0) && <section className="shopping-day-filter" aria-label="Filtrar por días">
          <div className="shopping-day-options" role="group" aria-label="Días de la semana">
            <button type="button" className={`shopping-day-option shopping-day-all${!selectedDays.size ? " is-selected" : ""}`} aria-pressed={!selectedDays.size} onClick={() => setSelectedDays(new Set())}>Todos</button>
            {shoppingDaysWithDishes.map((day) => {
              const checked = selectedDays.has(day.key);
              return <button key={day.key} type="button" aria-label={day.label} className={`shopping-day-option${checked ? " is-selected" : ""}`} aria-pressed={checked} onClick={() => setSelectedDays((previous) => {
                const current = previous.values().next().value || "";
                const next = toggleShoppingDay(current, day.key);
                return next ? new Set([next]) : new Set();
              })}>{day.label.slice(0, 2)}</button>;
            })}
          </div>
        </section>}
      </div>
      <div className="shopping-page-shell" data-tour-id="shopping-list">
        <div className="kitchen-card shopping-main-card">
          <div
            className={`shopping-week-content ${contentSlideClass}`}
            onAnimationEnd={() => setContentSlideClass("")}
          >
          {tab === "pending" ? (
            <>
              {!narrowHeader && addRow}
              <div className="shopping-categories-wrap">
              {!Array.isArray(pendingByCategory) ? (
                <div className="shopping-empty-state"><EmptyStateIcon /><h4>No se pudo cargar la lista.</h4></div>
              ) : visiblePendingGroups.length === 0 ? (
                <div className="shopping-empty-state">
                  {purchasedCount ? <EmptyCheckIcon /> : <EmptyListIcon />}
                  <h4>{selectedDays.size ? "No hay ingredientes pendientes para estos días." : purchasedCount ? "Todo comprado por esta semana." : "No hay nada por comprar todavía."}</h4>
                </div>
              ) : (
                <>
                  {selectedDays.size ? <p className="shopping-day-quantity-note">Selecciona «Todos» para ver las cantidades semanales.</p> : null}
                  <div className="shopping-global-actions-row">
                    <button
                      type="button"
                      className="shopping-global-mark-all"
                      onClick={() => setAllItemsStatus("purchased")}
                    >
                      Marcar todo
                    </button>
                  </div>
                  <div className="shopping-categories shopping-categories-grid">
                    {visiblePendingGroups.map((group, groupIndex) => {
                      const category = { name: group.categoryInfo?.name || "Sin categoría", ...slugColor(group.categoryInfo?.slug), ...group.categoryInfo };
                      return (
                        <div
                          className="shopping-category-card"
                          key={`${group._section || "plan"}-${group.categoryId || group.categoryInfo?.slug || group.categoryInfo?.name}-${groupIndex}`}
                          style={{ "--category-bg": category.colorBg, "--category-text": category.colorText }}
                        >
                          <div className="shopping-category-head">
                            <h4>{group._section ? `${group._section} · ${category.name}` : category.name.toUpperCase()}</h4>
                            <span className="shopping-category-count">{group.items.length}</span>
                          </div>
                          <div className="shopping-items-flat-list">
                            {group.items.map((item) => {
                              const key = itemKey(item);
                              const recipeReferences = getShoppingSourceDetails(item);
                              const hasSources = recipeReferences.length > 0;
                              return (
                                <div data-shopping-row={key} className={`shopping-item-flat ${transitioningItemKey === key ? "is-leaving" : ""}`} key={key}>
                                  <div className="shopping-item-main">
                                    <button
                                      className="shopping-check"
                                      type="button"
                                      data-tour-id="shopping-item"
                                      onClick={() => setItemStatus({ ...item, categoryInfo: group.categoryInfo }, "purchased")}
                                      aria-label={`Marcar ${item.displayName} como comprado`}
                                    >
                                      <span className="shopping-check-dot"><Check size={12} aria-hidden="true" /></span>
                                    </button>
                                    <div className="shopping-item-name-col">
                                      <span className="shopping-item-text">{item.displayName}{!selectedDays.size && shoppingQuantity(item) && <strong className="shopping-measure"> · {shoppingQuantity(item)}</strong>}</span>
                                      {isManualShoppingItem(item) ? (
                                        selectedDays.size > 0 && <span className="shopping-source-summary">Manual</span>
                                      ) : hasSources ? (
                                        <button
                                          type="button"
                                          className="shopping-source-toggle"
                                          aria-expanded={ingredientDetailOpenId === key}
                                          aria-controls={`shopping-source-${key}`}
                                          onClick={() => setIngredientDetailOpenId((current) => current === key ? null : key)}
                                        >{recipeReferences.length === 1 ? "¿Para qué?" : `¿Para qué? (${recipeReferences.length})`} <ChevronSmallIcon className="shopping-source-chevron" /></button>
                                      ) : (
                                        selectedDays.size > 0 && <span className="shopping-source-summary">Sin día asignado</span>
                                      )}
                                    </div>
                                    {!selectedDays.size && !shoppingQuantity(item) ? <div className="shopping-item-controls" aria-busy={quantityChanges.some(c => c.id === item.itemId)}>
                                    <button
                                      className="shopping-qty-button"
                                      type="button"
                                      disabled={visibleCount(item) < 1} onClick={() => adjustItemOccurrences(item, -1)}
                                      aria-label={`Reducir cantidad de ${item.displayName}`}
                                    >
                                      <MinusIcon />
                                    </button>
                                    <span className="shopping-item-amount">{Math.max(0, visibleCount(item))}</span>
                                    <button
                                      className="shopping-qty-button"
                                      type="button"
                                      disabled={visibleCount(item) < 1} onClick={() => adjustItemOccurrences(item, 1)}
                                      aria-label={`Aumentar cantidad de ${item.displayName}`}
                                    >
                                      <PlusIcon />
                                    </button>
                                    </div> : null}
                                  </div>
                                  {hasSources ? <div className="shopping-source-details" id={`shopping-source-${key}`} hidden={ingredientDetailOpenId !== key}>
                                    {recipeReferences.map((recipe) => <span key={recipe.key}>{recipe.label}</span>)}
                                  </div> : null}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            </>
          ) : null}

          {tab === "purchased" ? (
            <div className="shopping-categories">
              {!Array.isArray(purchasedByStoreDay) ? (
                <div className="shopping-empty-state"><EmptyStateIcon /><h4>No se pudo cargar la lista.</h4></div>
              ) : visiblePurchasedGroups.length === 0 ? (
                <div className="shopping-empty-state"><EmptyHistoryIcon /><h4>{selectedDays.size ? "No hay ingredientes comprados para estos días." : "No hay nada comprado esta semana."}</h4></div>
              ) : (
              <>
              <div className="shopping-unmark-bar">
                <ActionButton keepLayout variant="secondary"
                  type="button"
                  className="kitchen-button secondary shopping-unmark-all-btn"
                  onClick={() => setUnmarkAllOpen(true)}
                >
                  Pasar todo a pendiente
                </ActionButton>
              </div>
              {visiblePurchasedGroups.map((group) => (
                <div className="shopping-category-card shopping-purchased-card" key={`${group.purchasedDate}-${group.storeId || "none"}-${group.purchaseSessionId || ""}`}>
                  <div className="shopping-purchased-card-head">
                    <div className="shopping-purchased-card-meta">
                      <span className="shopping-trip-date">{formatTripDate(group.purchasedDate)}</span>
                      <span className="shopping-purchased-by"> · por {group.purchasedByName || "Usuario"}</span>
                      {group.sessionAmount != null ? (
                        editingGroupSessionId === group.purchaseSessionId ? (
                          <form
                            className="shopping-trip-amount-form"
                            onSubmit={(e) => { e.preventDefault(); void saveGroupAmount(group); }}
                          >
                            <input
                              className="kitchen-input shopping-trip-amount-input"
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              value={editingGroupAmount}
                              onChange={(e) => setEditingGroupAmount(e.target.value)}
                              onKeyDown={(e) => { if (e.key === "Escape") setEditingGroupSessionId(null); }}
                              autoFocus
                            />
                            <button type="submit" className="shopping-trip-amount-save" aria-label="Guardar"><Check size={12} aria-hidden="true" /></button>
                            <button type="button" className="shopping-trip-amount-cancel" aria-label="Cancelar" onClick={() => setEditingGroupSessionId(null)}><X size={12} aria-hidden="true" /></button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="shopping-trip-amount"
                            onClick={() => { setEditingGroupSessionId(group.purchaseSessionId); setEditingGroupAmount(String(group.sessionAmount ?? "")); }}
                            title="Editar importe"
                          >
                            {formatCurrency(group.sessionAmount)}
                            <PencilIcon className="shopping-trip-amount-pencil" />
                          </button>
                        )
                      ) : null}
                    </div>
                    <div className="shopping-purchased-card-controls">
                      <OriginSelect label="Supermercado" value={group.storeId || ""}
                        onChange={(val) => {
                          if (val === "__add__") { void createStoreFromDropdown(); return; }
                          void updateGroupStore(group, val || null);
                        }}
                        options={[{value:"",label:"Sin supermercado"},...stores.map(store => ({value:store._id,label:store.name})),{value:"__add__",label:"Añadir supermercado…"}]}/>
                      {budgetFeatureEnabled && group.purchaseSessionId && !group.completed && group.sessionAmount == null ? (
                        <ActionButton keepLayout variant="primary"
                          type="button"
                          className="kitchen-button is-small"
                          onClick={() => openPurchaseConfirmModal({
                            id: group.purchaseSessionId,
                            itemCount: group.items.length,
                            storeId: group.storeId || null,
                            storeName: group.storeName || null,
                            weekStart: group.purchasedDate,
                            items: group.items.map((item) => ({ name: item.name || item.displayName || item.canonicalName || "—", occurrences: Number(item.occurrences) || 1 }))
                          })}
                        >
                          Confirmar gasto
                        </ActionButton>
                      ) : null}
                    </div>
                  </div>
                  <div className="shopping-items-list shopping-items-list-purchased">
                    {group.items.map((item) => {
                      const key = itemKey(item);
                      return (
                        <div className={`shopping-item purchased ${transitioningItemKey === key ? "is-leaving" : ""} ${recentlyMovedItemKey === key ? "is-entering" : ""}`} key={key}>
                          <button className="shopping-check is-checked" aria-label={`Volver a marcar ${item.displayName} como pendiente`} type="button" onClick={() => setItemStatus(item, "pending")}><span className="shopping-check-dot"><Check size={12} aria-hidden="true" /></span></button>
                          <span className="shopping-item-text">{item.displayName}{!selectedDays.size && shoppingQuantity(item) && <strong className="shopping-measure"> · {shoppingQuantity(item)}</strong>}</span>
                          {isManualShoppingItem(item) && selectedDays.size > 0 ? <span className="shopping-day-item-note">Añadidos manualmente</span> : null}
                          {!isManualShoppingItem(item) && selectedDays.size > 0 && !hasReliableShoppingDays(item) ? <span className="shopping-day-item-note">Sin día asignado</span> : null}
                          {!selectedDays.size && !shoppingQuantity(item) && item.occurrences > 1 ? <span className="shopping-item-amount">x{item.occurrences}</span> : null}
                          <button className="shopping-remove-item" type="button" onClick={() => removeItem(item)} aria-label={`Eliminar ${item.displayName}`} title="Eliminar">
                            <MinusIcon />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              </>
              )}
            </div>
          ) : null}

          {tab === "sessions" ? (
            <div className="shopping-categories">
              {sessionsTabBusy ? (
                <div className="shopping-session-cards skeleton-session-cards">
                  {Array.from({ length: 2 }).map((_, index) => (
                    <div className="shopping-session-card skeleton-session-card" key={index}>
                      <div className="shopping-session-card-header">
                        <div className="shopping-session-card-info">
                          <Skeleton className="skeleton-session-title" />
                          <Skeleton className="skeleton-session-sub" />
                        </div>
                        <Skeleton className="skeleton-cta-button" />
                      </div>
                      <div className="shopping-session-card-items">
                        <Skeleton className="skeleton-small-pill" />
                        <Skeleton className="skeleton-small-pill is-wide" />
                        <Skeleton className="skeleton-small-pill" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : sessionsTabError ? (
                <div className="kitchen-alert error">{sessionsTabError}</div>
              ) : allPendingSessions.length === 0 ? (
                <div className="shopping-empty-state"><EmptyCheckIcon /><h4>No hay compras pendientes de confirmar.</h4></div>
              ) : (
                <div className="shopping-session-cards">
                  {allPendingSessions.map((session) => (
                    <div className="shopping-session-card" key={session.id}>
                      <div className="shopping-session-card-header">
                        <div className="shopping-session-card-info">
                          <strong className="shopping-session-card-title">
                            {session.weekStart ? `Semana del ${formatTripDate(session.weekStart)}` : "Sin fecha"}
                          </strong>
                          <span className="shopping-session-card-sub">
                            {session.itemCount} producto{session.itemCount !== 1 ? "s" : ""}
                            {session.storeName ? ` · ${session.storeName}` : " · Sin supermercado"}
                          </span>
                        </div>
                        <ActionButton keepLayout variant="primary"
                          type="button"
                          className="kitchen-button is-small"
                          onClick={() => openPurchaseConfirmModal(session)}
                        >
                          Confirmar gasto
                        </ActionButton>
                      </div>
                      {session.items?.length > 0 ? (
                        <div className="shopping-session-card-items">
                          {session.items.map((item, idx) => (
                            <span key={idx} className="shopping-session-item-chip">
                              {item.name}{item.occurrences > 1 ? ` ×${item.occurrences}` : ""}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
          </div>{/* end shopping-week-content */}
        </div>
      </div>
      {tab !== "sessions" && budgetFeatureEnabled && hasOpenPurchase && !purchaseConfirmOpen &&
        <ActionButton keepLayout variant="primary" type="button" className="kitchen-button lf-finish-purchase" onClick={()=>openPurchaseConfirmModal(openPurchaseSession)}><span>Terminar compra</span><span className="ticket-hint">Con foto del ticket o a mano</span></ActionButton>}
      {budgetFeatureEnabled && tab !== "sessions" && (
        <button type="button" className="shopping-review-link" onClick={() => setTab("sessions")}>
          Compras por confirmar{pendingPurchaseSessions.length ? ` (${pendingPurchaseSessions.length})` : ""}
        </button>
      )}
      {purchaseConfirmOpen && createPortal(<div className="lf-purchase-backdrop" onClick={closePurchaseConfirm}><section ref={purchaseDialogRef} tabIndex={-1} role="dialog" aria-modal="true" id="finish-shopping" className="kitchen-card shopping-confirm-sheet" aria-label="Terminar compra" onClick={event => event.stopPropagation()}>
          <h3>Terminar compra</h3>
          {purchaseConfirmTarget?.weekStart ? (
            <p className="shopping-confirm-week-label">
              {formatWeekLabel(purchaseConfirmTarget.weekStart)} · {purchaseConfirmTarget.itemCount} {purchaseConfirmTarget.itemCount === 1 ? "producto" : "productos"}
            </p>
          ) : null}
          <ReceiptReader key={purchaseConfirmTarget?.id} prefs={prefs} onReview={reviewReceipt} onEvidence={evidence=>{receiptEvidenceRef.current=evidence;}}
            storeName={purchaseConfirmStoreId === "other" ? otherStore : stores.find(s => s._id === purchaseConfirmStoreId)?.name}
            total={purchaseConfirmAmount} busy={purchaseConfirmBusy} onReading={setReadingTicket}/>
          <fieldset className="lf-payment" disabled={purchaseConfirmBusy || readingTicket}>
            <legend>Datos de la compra</legend>
          <div className="kitchen-field">
            <span className="kitchen-label">Supermercado</span>
            <OriginSelect label="Supermercado" placeholder="Seleccionar supermercado" value={purchaseConfirmStoreId} onChange={setPurchaseConfirmStoreId} disabled={purchaseConfirmBusy || readingTicket} options={[{value:"",label:"Sin supermercado"}, ...stores.map(store => ({value:store._id,label:store.name,habitual:prefs.recent?.[0] === store._id})),{value:"other",label:"Otro supermercado"}]} />
            {prefs.recent?.length > 0 && <div className="lf-recent-stores">{prefs.recent.slice(0,3).map(id => { const store = stores.find(item => item._id === id); return store ? <button type="button" key={id} className={`phdr-seg${purchaseConfirmStoreId === id ? " is-active" : ""}`} aria-pressed={purchaseConfirmStoreId === id} onClick={() => setPurchaseConfirmStoreId(id)}>{store.name}</button> : null; })}</div>}
          </div>
          {purchaseConfirmStoreId==="other" && <label className="kitchen-field">Nombre del supermercado<input className="kitchen-input" maxLength={80} value={otherStore} onChange={e=>setOtherStore(e.target.value)}/></label>}
          {prefs.hideAmount && !showAmount ? <ActionButton keepLayout variant="secondary" className="kitchen-button secondary" type="button" onClick={()=>setShowAmount(true)}>Añadir importe</ActionButton> : <label className="kitchen-field">
            <span className="kitchen-label">Total (€) · opcional</span>
            <input
              className="kitchen-input"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={purchaseConfirmAmount}
              onChange={(event) => setPurchaseConfirmAmount(event.target.value)}
              placeholder="0,00"
              disabled={purchaseConfirmBusy}
            />
          </label>}
          </fieldset>
          <ActionButton keepLayout variant="primary" loading={purchaseConfirmBusy} type="button" className="kitchen-button" onClick={completePendingPurchase} disabled={purchaseConfirmBusy || readingTicket}>
            {purchaseConfirmBusy ? "Guardando…" : purchaseConfirmAmount ? "Guardar compra" : "Cerrar sin importe"}
          </ActionButton>
          <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" disabled={purchaseConfirmBusy}
            onClick={closePurchaseConfirm}>Ahora no</ActionButton>
        </section></div>, document.body)}
      <ModalSheet
        open={unmarkAllOpen}
        title="Pasar todo a pendiente"
        onClose={() => setUnmarkAllOpen(false)}
        actions={(
          <>
            <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={() => setUnmarkAllOpen(false)}>
              Cancelar
            </ActionButton>
            <ActionButton keepLayout variant="primary"
              type="button"
              className="kitchen-button"
              onClick={() => { setUnmarkAllOpen(false); void setAllItemsStatus("pending"); }}
            >
              Sí, descomprar todo
            </ActionButton>
          </>
        )}
      >
        <p className="kitchen-muted">
          Todos los productos comprados volverán a estar pendientes. Esta acción no se puede deshacer.
        </p>
      </ModalSheet>
      {quickCreateOpen ? (
        <div className="kitchen-modal-backdrop" role="presentation" onClick={closeQuickCreateModal}>
          <div
            className="kitchen-modal shopping-ingredient-create-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Crear ingrediente"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="kitchen-modal-header">
              <h3>Crear ingrediente</h3>
              <p className="kitchen-muted">Elige la categoría antes de añadirlo a la lista.</p>
            </div>
            <label className="kitchen-field">
              <span className="kitchen-label">Ingrediente</span>
              <input
                className="kitchen-input"
                value={quickCreateName}
                onChange={(event) => setQuickCreateName(event.target.value)}
                disabled={quickBusy}
              />
            </label>
            <label className="kitchen-field">
              <span className="kitchen-label">Categoría</span>
              <div className="shopping-modal-category-field" ref={quickCategoryFieldRef}>
                <input
                  className="kitchen-input shopping-modal-category-input"
                  value={quickCategorySearch}
                  onChange={(event) => {
                    setQuickCategorySearch(event.target.value);
                    setQuickCategoryMenuOpen(true);
                  }}
                  onFocus={() => {
                    setQuickCategoryMenuOpen(true);
                    if (!quickCategories.length && !quickCategoriesLoading) {
                      void loadQuickCategories();
                    }
                  }}
                  placeholder={selectedQuickCategory ? selectedQuickCategory.name : "Buscar o seleccionar categoría"}
                  disabled={quickBusy || quickCategoriesLoading}
                  aria-expanded={quickCategoryMenuOpen}
                  aria-haspopup="listbox"
                />
              </div>
              {quickCategoriesLoading ? (
                <p className="kitchen-muted">Cargando categorías...</p>
              ) : quickCategoriesError ? (
                <p className="kitchen-inline-error">{quickCategoriesError}</p>
              ) : null}
            </label>
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={closeQuickCreateModal}
                disabled={quickBusy}
              >
                <CloseIcon /> Cancelar
              </ActionButton>
              <ActionButton keepLayout variant="primary"
                type="button"
                className="kitchen-button"
                onClick={() => handleQuickCreate(quickCreateName,quickCategoryId)}
                disabled={quickBusy || quickCategoriesLoading || !quickCreateName.trim() || !quickCategoryId}
              >
                <ConfirmIcon /> {quickBusy ? "Guardando..." : "Crear"}
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}
      {quickCreateOpen && quickCategoryMenuOpen && quickCategoryMenuPosition ? createPortal(
        <div
          ref={quickCategoryMenuRef}
          className={`shopping-modal-category-menu is-floating ${quickCategoryMenuPosition.placement === "top" ? "is-above" : ""}`}
          role="listbox"
          aria-label="Categorías"
          style={{
            left: quickCategoryMenuPosition.left,
            width: quickCategoryMenuPosition.width,
            top: quickCategoryMenuPosition.top,
            bottom: quickCategoryMenuPosition.bottom,
            maxHeight: quickCategoryMenuPosition.maxHeight
          }}
        >
          {quickCategoriesLoading ? (
            <div className="shopping-modal-category-empty">Cargando categorías...</div>
          ) : quickCategoriesError ? (
            <div className="shopping-modal-category-empty is-error">{quickCategoriesError}</div>
          ) : filteredQuickCategories.length ? filteredQuickCategories.map((category) => {
            const isSelected = category._id === quickCategoryId;
            return (
              <button
                key={category._id}
                type="button"
                className={`shopping-modal-category-option ${isSelected ? "is-selected" : ""}`}
                onClick={() => {
                  setQuickCategoryId(category._id);
                  setQuickCategorySearch(category.name);
                  setQuickCategoryMenuOpen(false);
                }}
              >
                {category.name}
              </button>
            );
          }) : (
            <div className="shopping-modal-category-empty">No hay categorías que coincidan.</div>
          )}
        </div>,
        document.body
      ) : null}

      {basicsPopupOpen && (
        <BasicsPopup
          weekStart={weekStart}
          plan={user}
          currentPendingCanonicals={currentPendingCanonicals}
          currentPendingIngredientIds={currentPendingIngredientIds}
          onClose={() => setBasicsPopupOpen(false)}
          onBasicCreated={() => notifyWeekly("basic_created")}
          onApplied={({ addedCount }) => {
            setBasicsPopupOpen(false);
            if (addedCount > 0) {
              queryClient.invalidateQueries({ queryKey: ["shopping", weekStart] });
              void loadList({ silent: true });
              clearTimeout(basicsToastTimerRef.current);
              setBasicsToast(`${addedCount} básico${addedCount !== 1 ? "s" : ""} añadido${addedCount !== 1 ? "s" : ""} a la lista ✓`);
              basicsToastTimerRef.current = setTimeout(() => setBasicsToast(""), 5000);
              // Weekly challenge: basics added to shopping list
              notifyWeekly("basic_added_to_list");
            }
          }}
        />
      )}
      {basicsToast ? (
        <div className="basics-toast" role="status" aria-live="polite" onClick={() => setBasicsToast("")}>
          {basicsToast}
        </div>
      ) : null}

      {/* Budget breakdown modal */}
      {budgetModalOpen ? (
        <div className="shopping-budget-modal-backdrop" role="presentation" onClick={() => setBudgetModalOpen(false)}>
          <div
            className="shopping-budget-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Desglose del presupuesto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shopping-budget-modal-header">
              <h3 className="shopping-budget-modal-title">Presupuesto semanal</h3>
              <button
                type="button"
                className="shopping-budget-modal-close"
                onClick={() => setBudgetModalOpen(false)}
                aria-label="Cerrar"
              >
                <CloseIcon style={{ width: 18, height: 18 }} />
              </button>
            </div>
            <div className="shopping-budget-row">
              <button type="button" className="shopping-budget-card shopping-budget-card-button" onClick={() => { setBudgetModalOpen(false); openWeeklyBudgetPanel(); }}>
                <span className="shopping-budget-label">Budget semanal</span>
                <strong className="shopping-budget-amount">{formatCurrency(budget?.weeklyBudget)}</strong>
              </button>
              <button type="button" className="shopping-budget-card shopping-budget-card-button shopping-budget-card--spent" onClick={() => { setBudgetModalOpen(false); openWeeklyBudgetPanel(); }}>
                <span className="shopping-budget-label">Gastado esta semana</span>
                <strong className="shopping-budget-amount">{formatCurrency(budget?.spent)}</strong>
              </button>
              <button type="button" className="shopping-budget-card shopping-budget-card-button shopping-budget-card--available" onClick={() => { setBudgetModalOpen(false); openWeeklyBudgetPanel(); }}>
                <span className="shopping-budget-label">Disponible</span>
                <strong className="shopping-budget-amount">{formatCurrency(budget?.available)}</strong>
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {createPortal(
        <div className="hf-toast-stack" aria-live="polite" aria-atomic="false">
          {/* Push-based toasts (success, error) */}
          {toasts.map((toast) => (
            <div key={toast.id} className={`hf-toast hf-toast--${toast.type}`} role="status">
              {toast.type === "success"
                ? <CheckCircle size={16} className="hf-toast-icon" aria-hidden="true" />
                : <AlertCircle size={16} className="hf-toast-icon" aria-hidden="true" />}
              <span className="hf-toast-msg">{toast.message}</span>
              {toast.actionLabel ? (
                <button type="button" className="hf-toast-action-btn" onClick={() => { toast.onAction?.(); dismissToast(toast.id); }}>
                  {toast.actionLabel}
                </button>
              ) : null}
              <button type="button" className="hf-toast-dismiss" onClick={() => dismissToast(toast.id)} aria-label="Cerrar">
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
      {"serviceWorker" in navigator && "indexedDB" in window && <div className="lf-local">
        <label><input type="checkbox" checked={deviceEnabled} disabled={deviceBusy} onChange={async event => {
          const enabled = event.target.checked;
          setDeviceBusy(true);
          let activated = false;
          try {
            const db = await deviceList();
            const scope = db.scopeOf(user);
            if (!scope || activeWeekRef.current !== weekStart) return;
            if (enabled) {
              await shoppingWrites.drain();
              if (!confirmedList.current || activeWeekRef.current !== weekStart) return;
              await db.enable(scope);
              activated = true;
              await db.snapshot(scope, weekStart, confirmedList.current);
              if (!(await db.readWeeks(scope)).some(w => w.week === weekStart))
                throw new Error("No se pudo guardar la semana.");
            } else {
              if ((await db.readWeeks(db.scopeOf(user))).some(w => w.changes.length) &&
                  !window.confirm("Se borrarán los cambios pendientes de sincronización. ¿Continuar?")) return;
              await db.forgetShopping();
            }
            setDeviceEnabled(enabled);
            setSyncMessage(enabled ? "Copia local activada." : "Copia local eliminada.");
          } catch {
            if (activated) {
              const db = await deviceList();
              if (db.currentScope() === db.scopeOf(user)) await db.forgetShopping().catch(() =>
                console.warn("No se pudo borrar la copia incompleta."));
            }
            setSyncMessage("No se pudo cambiar la copia local. Comprueba el espacio disponible y los permisos del navegador.");
          } finally {
            setDeviceBusy(false);
          }
        }} /> Usar la lista sin conexión</label>
        <small>Solo en dispositivos de confianza. Las listas que abras estarán disponibles sin iniciar sesión durante 24 horas.</small>
        {deviceEnabled && <a href={"/compra-offline.html?week=" + weekStart}>Abrir copia local</a>}
      </div>}
    </KitchenLayout>
  );
}
