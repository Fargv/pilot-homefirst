import ActionButton from "../components/ui/Button.jsx";
import DayCardHeader from "../components/DayCardHeader.jsx";
import FocusLayer from "../components/FocusLayer.jsx";
import { useDetailMotion } from "../hooks/useDetailMotion.js";
import Leftovers, { ContainerIcon, LeftoverBody, snapshot } from "../components/Leftovers.jsx";
import { useRememberedView } from "../weekContext.jsx";
import HoldToConfirm from "../components/ui/HoldToConfirm.jsx";
import Delayed from "../components/Delayed.jsx";
import { getRecipeBaseServings, displayIngredientQuantity } from "../utils/recipeScaling.js";
import { usePillGlide } from "../hooks/usePillGlide.js";
import { useDaySwapDrag } from "../hooks/useDaySwapDrag.js";
import OriginMenu from "../components/ui/OriginMenu.jsx";
import OriginSelect from "../components/ui/OriginSelect.jsx";
import DishAlternatives from "../components/DishAlternatives.jsx";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { localDay, mondayOf } from "../utils/calendar.js";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Trash2, Sun, Moon, BookOpen, ChevronRight, Shuffle, User as UserLucide, Check, MoreHorizontal, RotateCw, Utensils } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiRequest } from "../api.js";
import { createSyncedApi, dishesQuery, fetchCached, membersQuery, planningQuery, queryClient, userQuery } from "../queryClient.js";

// Planning edits affect the week plan and the shopping list
const savePreference = createSyncedApi([["user"]]);
const saveLeftovers = createSyncedApi([["planning"]]);
const apiSync = createSyncedApi([["planning"], ["shopping"]]);
import { useAuth } from "../auth";
import WeekDayTabs from "../components/WeekDayTabs.jsx";
import IngredientPicker from "../components/IngredientPicker.jsx";
import DishModal from "../components/DishModal.jsx";
import RecipeModal from "../components/RecipeModal.jsx";
import { resolveCategoryCode } from "../components/categoryIconMap.js";
import { getDishOrigin } from "../utils/dishOrigin.js";
import WeekPageSkeleton from "../components/WeekPageSkeleton.jsx";
import WeekDatePicker, { formatWeekRange } from "../components/ui/WeekDatePicker.jsx";
import KitchenLayout from "../Layout.jsx";
import ShareWhatsAppButton from "../components/ShareWhatsAppButton.jsx";
import { buildWeekShareUrl, normalizeWeekParam } from "../deepLinks.js";
import { normalizeIngredientName } from "../utils/normalize.js";
import { getUserColorById } from "../utils/userColors";
import { getUserInitialsFromProfile } from "../utils/userInitials.js";
import { useActiveWeek } from "../weekContext.jsx";
import { canRandomizeFullWeek, canUseDinnersFeature, isWeekRandomizationUnavailableError } from "../subscription.js";
import { ProGateButton } from "../components/ui/ProBadge.jsx";
import { useSubscriptionsEnabled } from "../monetization.jsx";
import DinnerUpgradeBanner from "../components/ui/DinnerUpgradeBanner.jsx";
import PageHeader, { FixedMobileHeader, useNarrowHeader } from "../components/PageHeader.jsx";
import ModalSheet from "../components/ui/ModalSheet.jsx";
import CategoryThumbnail from "../components/CategoryThumbnail.jsx";
import { useOnboarding } from "../contexts/OnboardingContext.jsx";
import { emitOnboardingEvent, onTourPrepare, ONBOARDING_EVENTS, TOUR_PREPARE } from "../components/tour/guidedOnboardingEvents.js";
import { useWeeklyChallenge } from "../contexts/WeeklyChallengeContext.jsx";

const CATEGORY_EMOJI_BY_CODE = {
  carne: "🥩",
  pollo_aves: "🍗",
  pescado: "🐟",
  legumbres: "🫘",
  pasta: "🍝",
  arroz: "🍚",
  verduras: "🥦",
  huevos: "🥚"
};

const DAY_CARD_STYLES = [
  { background: "#eef2ff", color: "#1f2a60" },
  { background: "#ecfeff", color: "#134e4a" },
  { background: "#fef9c3", color: "#713f12" },
  { background: "#fce7f3", color: "#831843" },
  { background: "#dcfce7", color: "#14532d" },
  { background: "#ffedd5", color: "#7c2d12" },
  { background: "#ede9fe", color: "#4c1d95" }
];

function getMondayISO(date = new Date()) {
  return mondayOf(localDay(date));
}

function formatDateLabel(dateString) {
  if (!dateString) {
    return "Sin fecha";
  }
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return "Sin fecha";
  }
  return date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
}

function addDaysToISO(dateString, days) {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parseISODateInput(dateString) {
  const [year, month, day] = String(dateString || "").split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeWeekStart(dateString) {
  const parsed = parseISODateInput(dateString);
  if (!parsed) return getMondayISO();
  return getMondayISO(parsed);
}

function ChevronIcon(props) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}
function DiceIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect x="4.5" y="4.5" width="15" height="15" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="9" cy="9" r="1.3" fill="currentColor" />
      <circle cx="15" cy="15" r="1.3" fill="currentColor" />
      <circle cx="9" cy="15" r="1.3" fill="currentColor" />
    </svg>
  );
}
function EditIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M4 20h4l10.5-10.5a1.4 1.4 0 0 0 0-2L16.5 5a1.4 1.4 0 0 0-2 0L4 15.5V20z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M13.5 6.5l4 4" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}
function EyeIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.8" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}
function SwapIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M7 7h10l-2.5-2.5M17 7l-2.5 2.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 17H7l2.5-2.5M7 17l2.5 2.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function TrashIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M5 7h14M9 7V5.8c0-.9.7-1.6 1.6-1.6h2.8c.9 0 1.6.7 1.6 1.6V7m-8.6 0 .7 11a1.6 1.6 0 0 0 1.6 1.5h6.6a1.6 1.6 0 0 0 1.6-1.5l.7-11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M10 11.2v5.5M14 11.2v5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function SaveIcon(props) {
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

function BookIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M4 4h7a2 2 0 0 1 2 2v13a1.5 1.5 0 0 0-1.5-1.5H4V4z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M20 4h-7a2 2 0 0 0-2 2v13a1.5 1.5 0 0 1 1.5-1.5H20V4z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}
function PackageIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M21 16V8a2 2 0 0 0-1-1.73L13 2.27a2 2 0 0 0-2 0L4 6.27A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function UserIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function ChevronDownIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const MAX_DISH_RESULTS = 8;

const OPTIONAL_WEEKEND_DAY_OFFSETS = {
  saturday: 5,
  sunday: 6
};

function normalizeMealType(value) {
  return String(value || "").toLowerCase() === "dinner" ? "dinner" : "lunch";
}

function dayMealType(day) {
  return normalizeMealType(day?.mealType || "lunch");
}

function mergeIngredientLists(...lists) {
  const merged = new Map();
  lists.flat().filter(Boolean).forEach((item) => {
    const displayName = String(item?.displayName || "").trim();
    const canonicalName = String(
      item?.canonicalName || normalizeIngredientName(displayName)
    ).trim();
    if (!displayName || !canonicalName) return;
    const key = item?.ingredientId || canonicalName;
    if (!merged.has(key)) {
      merged.set(key, {
        ...item,
        displayName,
        canonicalName
      });
    }
  });
  return Array.from(merged.values());
}

function isActiveMember(user) {
  return user?.active !== false;
}

function resolveDayAttendees(day, users = [], mealType = "lunch") {
  if (Array.isArray(day?.attendeeIds) && day.attendeeIds.length > 0) {
    return day.attendeeIds.map((item) => String(item));
  }
  if (Array.isArray(day?.attendeeIds) && Number(day?.attendeeCount ?? 0) === 0) return [];
  if (normalizeMealType(mealType) === "dinner") {
    return users
      .filter((member) => isActiveMember(member) && member?.dinnerActive !== false)
      .map((member) => String(member.id));
  }
  return users
    .filter((member) => isActiveMember(member))
    .map((member) => String(member.id));
}

function resolveDayExtraGuests(day) {
  const value = Number(day?.extraGuests ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function resolveDayDinerCount(day, users = [], mealType = "lunch") {
  const memberCount = resolveDayAttendees(day, users, mealType).length;
  const guests = resolveDayExtraGuests(day);
  if (memberCount + guests > 0) return memberCount + guests;
  const legacyCount = Number(day?.attendeeCount ?? day?.servings ?? 0);
  return Number.isFinite(legacyCount) && legacyCount > 0 ? Math.floor(legacyCount) : 0;
}

function normalizeExclusionKey(value) {
  return String(value || "").trim().toLowerCase();
}

function isOptionalWeekendDayKey(dayKey, weekStart) {
  if (!dayKey || !weekStart) return false;
  return dayKey === addDaysToISO(weekStart, OPTIONAL_WEEKEND_DAY_OFFSETS.saturday)
    || dayKey === addDaysToISO(weekStart, OPTIONAL_WEEKEND_DAY_OFFSETS.sunday);
}

export default function WeekPage() {
  const narrowHeader = useNarrowHeader();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { notify: notifyOnboarding } = useOnboarding();
  const { notify: notifyWeekly } = useWeeklyChallenge();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeWeek: weekStart, setActiveWeek: setWeekStart } = useActiveWeek();
  const subscriptionsEnabled = useSubscriptionsEnabled();
  const [plan, setPlan] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [dishCategories, setDishCategories] = useState([]);
  const [dinnersEnabled, setDinnersEnabled] = useState(false);
  const [weekendsEnabledByDefault, setWeekendsEnabledByDefault] = useState(false);
  const [ingredientPolicy, setIngredientPolicy] = useState("ask");
  const [subscriptionPlan, setSubscriptionPlan] = useState("basic");
  const [householdPlanSource, setHouseholdPlanSource] = useState("");
  const [householdBetaProActive, setHouseholdBetaProActive] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    notifyOnboarding("visit_week");
    emitOnboardingEvent(ONBOARDING_EVENTS.PLANNING_OPENED);
  }, []);

  // Guided tutorial prepare hook: expose an empty day so the choose-dish and
  // randomize targets are visible (moves the mobile carousel; desktop grids
  // just rely on scrollIntoView).
  useEffect(() => onTourPrepare((action) => {
    if (action !== TOUR_PREPARE.REVEAL_EMPTY_PLANNING_DAY) return;
    const days = visibleDaysRef.current || [];
    const emptyIndex = days.findIndex((day) => !day?.mainDishId && !day?.isLeftovers);
    if (emptyIndex >= 0) setActiveIndex(emptyIndex);
  }), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { notifyWeekly("app_activity"); }, []);
  const [mealTab, setMealTab] = useRememberedView("meal", "lunch", value => ['lunch', 'dinner'].includes(value));
  const [loading, setLoading] = useState(true);
  const [dishesLoading, setDishesLoading] = useState(false);
  const [dishesLoadedForHouseholdKey, setDishesLoadedForHouseholdKey] = useState("");
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [proposal, setProposal] = useState(null);
  const [shoppingIssue, setShoppingIssue] = useState(null);
  const [weekNotice, setWeekNotice] = useState(null);
  const [dayStatus, setDayStatus] = useState({});
  const [dayErrors, setDayErrors] = useState({});
  const [assignmentFeedbackByDay, setAssignmentFeedbackByDay] = useState({});
  const [extraIngredientsByDay, setExtraIngredientsByDay] = useState({});
  const [addIngredientsOpen, setAddIngredientsOpen] = useState({});
  const [selectedDayState, setSelectedDay] = useState("");
  const [editingDays, setEditingDays] = useState({});
  const [assigningDayKey, setAssigningDayKey] = useState("");
  const [draftCookUserByDay, setDraftCookUserByDay] = useState({});
  const [persistedCookUserByDay, setPersistedCookUserByDay] = useState({});
  const [showCarouselControls, setShowCarouselControls] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [weekendPanelOpen, setWeekendPanelOpen] = useState(false);
  const edgeGesture = useRef(null);
  const [mainDishQueries, setMainDishQueries] = useState({});
  const [mainDishOpen, setMainDishOpen] = useState({});
  const [leftoverDay, setLeftoverDay] = useState(null);
  const [assigneeOpen, setAssigneeOpen] = useState({});
  const [moveTargetByDay, setMoveTargetByDay] = useState({});
  const [swapDialogDay, setSwapDialogDay] = useState(null);
  const [swapTargetDate, setSwapTargetDate] = useState("");
  const [swapBusy, setSwapBusy] = useState(false);
  const [undoDish, setUndoDish] = useState(null);
  const [alternativeDate, setAlternativeDate] = useState(null);
  const [previewDate, setPreviewDate] = useState(null);
  const swipeStart = useRef(null);
  const flipCloseTimer = useRef(null);
  const flipCloseIfOutside = useCallback((event) => {
    if (!previewDate) return;
    if (event.target.closest?.(".dc2-flip-stage.is-flipped")) return;
    if (event.target.closest?.(".dc2-btn-recipe,.dc2-back-recipe,[role='dialog']")) return;
    setPreviewDate(null);
  }, [previewDate]);
  useEffect(() => {
    if (!previewDate) return;
    document.addEventListener("pointerdown", flipCloseIfOutside, true);
    return () => document.removeEventListener("pointerdown", flipCloseIfOutside, true);
  }, [previewDate, flipCloseIfOutside]);
  useEffect(() => () => clearTimeout(flipCloseTimer.current), []);
  const closeFlipSoon = () => {
    clearTimeout(flipCloseTimer.current);
    flipCloseTimer.current = setTimeout(() => setPreviewDate(null), 420);
  };
  useEffect(() => {
    if (!undoDish) return;
    const timer = setTimeout(() => setUndoDish(null), 6500);
    return () => clearTimeout(timer);
  }, [undoDish]);
  const [moveDialogDay, setMoveDialogDay] = useState(null);
  const [moveDialogBusy, setMoveDialogBusy] = useState(false);
  const [deleteDialogDay, setDeleteDialogDay] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [attendeeDialogDay, setAttendeeDialogDay] = useState(null);
  const [attendeeDialogEditable, setAttendeeDialogEditable] = useState(false);
  const [attendeeDraftIds, setAttendeeDraftIds] = useState([]);
  const [attendeeDraftExtraGuests, setAttendeeDraftExtraGuests] = useState(0);
  const [attendeeDialogBusy, setAttendeeDialogBusy] = useState(false);
  const [attendeeDialogError, setAttendeeDialogError] = useState("");
  // Day-card "···" menu: bottom sheet on mobile, anchored dropdown on desktop.
  // Pure presentation state; actions delegate to the existing handlers.
  const [dayCardMenu, setDayCardMenu] = useState(null);
  const openDayCardMenu = (dayKey, buttonEl) => {
    setDayCardMenu({ dayKey, anchor: buttonEl });
  };
  const closeDayCardMenu = useCallback(() => setDayCardMenu(null), []);
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [dishModalName, setDishModalName] = useState("");
  const [dishModalDayKey, setDishModalDayKey] = useState(null);
  const [dishModalMode, setDishModalMode] = useState("main");
  const [dishModalMealType, setDishModalMealType] = useState("lunch");
  const [ingredientChoiceDialog, setIngredientChoiceDialog] = useState(null);
  const [weekRandomizing, setWeekRandomizing] = useState(false);
  const [weekDeleteConfirmOpen, setWeekDeleteConfirmOpen] = useState(false);
  const [weekDeleteBusy, setWeekDeleteBusy] = useState(false);
  const [weekDeleteStatus, setWeekDeleteStatus] = useState(null);
  const weekMutationLock = useRef(false);
  const deleteDialogRef = useDialogFocus(weekDeleteConfirmOpen, () => { if (!weekDeleteBusy) setWeekDeleteConfirmOpen(false); });
  const { openDetail, closeDetail } = useDetailMotion();
  const [recipeModal, setRecipeModal] = useState(null);
  const [weekendBusy, setWeekendBusy] = useState(false);
  const [randomizeMenuOpen, setRandomizeMenuOpen] = useState(false);
  const [randomizeDayContext, setRandomizeDayContext] = useState(null);
  const [catalogPickerOpen, setCatalogPickerOpen] = useState(false);
  const [randomizeCatalogPanelOpen, setRandomizeCatalogPanelOpen] = useState(false);
  const [selectedCatalogPackId, setSelectedCatalogPackId] = useState("");
  const [installedPacks, setInstalledPacks] = useState([]);
  const [installedPacksStatus, setInstalledPacksStatus] = useState("idle");
  const [installedPacksError, setInstalledPacksError] = useState("");
  const ingredientCache = useRef(new Map());
  const saveTimers = useRef({});
  const assignmentFeedbackTimers = useRef({});
  const carouselRef = useRef(null);
  const weekControlsRef = useRef(null);
  const weekVisualAnimations = useRef([]);
  const [weekMotion, setWeekMotion] = useState(null);
  const getWeekMotionElements = () => {
    const root = weekControlsRef.current;
    return root ? Array.from(root.querySelectorAll(".wdp-date-btn, .lf-week-mobile-tabs")) : [];
  };
  useLayoutEffect(() => {
    if (!narrowHeader || weekMotion?.week !== weekStart || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const displacement = weekMotion.forward ? 20 : -20;
    weekVisualAnimations.current.forEach(animation => animation.cancel());
    weekVisualAnimations.current = getWeekMotionElements().map(element =>
      element.animate([
        { transform: `translateX(${displacement}px)`, opacity: .25 },
        { transform: "translateX(0)", opacity: 1 }
      ], { duration: 220, easing: "cubic-bezier(.22,.75,.3,1)" })
    );
    return () => {
      weekVisualAnimations.current.forEach(animation => animation.cancel());
      weekVisualAnimations.current = [];
    };
  }, [weekMotion, weekStart, narrowHeader]);
  useEffect(() => {
    if (!weekMotion) return;
    const timer = setTimeout(() => setWeekMotion(null), 850);
    return () => clearTimeout(timer);
  }, [weekMotion]);
  const weekRandomizeRef = useRef(null);
  const dayRefs = useRef(new Map());
  const mainDishRefs = useRef(new Map());
  const selectedDayRef = useRef(selectedDayState);
  const editingDayKeyRef = useRef("");
  const weekDirRef = useRef(null);
  const [contentSlideClass, setContentSlideClass] = useState("");
  useEffect(() => {
    if (!contentSlideClass || !window.matchMedia("(max-width: 767px)").matches) return;
    const timer = setTimeout(() => setContentSlideClass(""), 300);
    return () => clearTimeout(timer);
  }, [contentSlideClass]);
  const [isNavLoading, setIsNavLoading] = useState(false);
  const hasEverLoadedRef = useRef(false);
  const hasInitializedRef = useRef(false);
  const pendingJumpToCurrentRef = useRef(false);
  const pendingMobileWeekDay = useRef(null);
  const pendingMobileDayTap = useRef(null);
  const dayTapMotionRef = useRef(null);
  const cancelDayTapMotion = useCallback(() => {
    const motion = dayTapMotionRef.current;
    dayTapMotionRef.current = null;
    if (!motion) return;
    clearTimeout(motion.timer);
    motion.animations.forEach(animation => animation.cancel());
  }, []);
  useEffect(() => () => cancelDayTapMotion(), [cancelDayTapMotion]);
  const mobileWeekAnchor = useRef(null);
  const mobileWeekArrival = useRef(null);
  const mobileUrlWeek = useRef(null);
  const lastHapticDay = useRef("");
  const assignIntentRef = useRef(null);
  const loadRequestSeqRef = useRef(0);
  const userRef = useRef(user);
  const weekStartRef = useRef(weekStart);
  const dishesRef = useRef(dishes);
  const visibleDaysRef = useRef([]);
  const shoppingChoiceResolverRef = useRef(null);
  const [dinnerUpgradeOpen, setDinnerUpgradeOpen] = useState(false);
  const safeDays = useMemo(() => (Array.isArray(plan?.days) ? plan.days : []), [plan]);
  const subscriptionAccess = useMemo(
    () => ({
      subscriptionPlan,
      planSource: householdPlanSource || user?.planSource,
      betaProActive: householdBetaProActive || user?.betaProActive,
      betaPro: user?.betaPro,
      subscriptionsEnabled
    }),
    [subscriptionPlan, householdPlanSource, householdBetaProActive, user?.planSource, user?.betaProActive, user?.betaPro, subscriptionsEnabled]
  );
  const canUseDinners = canUseDinnersFeature(subscriptionAccess);
  const selectedMealType = (dinnersEnabled && canUseDinners) ? normalizeMealType(mealTab) : "lunch";
  const mobilePlaceholderDays = useMemo(() => Array.from(
    { length: weekendsEnabledByDefault ? 7 : 5 },
    (_, offset) => ({ date: addDaysToISO(weekStart, offset), mealType: selectedMealType, placeholderWeek: true })
  ), [weekStart, selectedMealType, weekendsEnabledByDefault]);
  const visibleDays = useMemo(
    () => {
      const days = safeDays.filter(day => dayMealType(day) === selectedMealType);
      if (!narrowHeader) return days;
      const currentDays = days.filter(day => mondayOf(day.date?.slice(0, 10)) === weekStart);
      return currentDays.length || loading ? currentDays : mobilePlaceholderDays;
    },
    [safeDays, selectedMealType, narrowHeader, weekStart, mobilePlaceholderDays, loading]
  );
  const visibleDayKeySet = useMemo(
    () => new Set(visibleDays.map((day) => day?.date?.slice(0, 10)).filter(Boolean)),
    [visibleDays]
  );
  // A mobile render always selects a date belonging to its displayed week,
  // even when a router update and a scroll callback arrive in different batches.
  const pendingSelection = narrowHeader && pendingMobileWeekDay.current?.week === weekStart
    ? pendingMobileWeekDay.current
    : null;
  const selectedDay = pendingSelection
    ? (pendingSelection.last ? visibleDays.at(-1) : visibleDays[0])?.date?.slice(0, 10) || ""
    : narrowHeader && !visibleDayKeySet.has(selectedDayState)
      ? visibleDays[0]?.date?.slice(0, 10) || ""
      : selectedDayState;
  const displayedDayIndex = narrowHeader
    ? visibleDays.findIndex(day => day.date?.slice(0, 10) === selectedDay)
    : activeIndex;
  const isCurrentWeek = weekStart === getMondayISO();
  const isOwnerAdmin = user?.role === "owner" || user?.role === "admin";
  const undoDay = undoDish && plan?._id === undoDish.planId && plan.updatedAt === undoDish.updatedAt &&
    selectedMealType === undoDish.mealType && visibleDays.find(day => day.date.slice(0, 10) === undoDish.dayKey);
  const alternativeDay = alternativeDate && visibleDays.find(d => d.date?.slice(0, 10) === alternativeDate);
  useEffect(() => {
    setAlternativeDate(null);
    setPreviewDate(null);
    setWeekendPanelOpen(false);
  }, [weekStart, selectedMealType, user?.activeHouseholdId]);
  const [explainDinner, setExplainDinner] = useState(false);
  const [pastEdits, setPastEdits] = useState([]);
  const pastLocked = key => key < localDay() && !pastEdits.includes(key);
  const isDiodGlobalMode = user?.globalRole === "diod" && !user?.activeHouseholdId;
  const hasIncompleteVisibleDays = visibleDays.some((day) => !day?.mainDishId && !day?.isLeftovers);
  const mealGlide = usePillGlide(selectedMealType);
  const canShowWeekRandomize = Boolean(plan && visibleDays.length && hasIncompleteVisibleDays);
  const canUseFullWeekRandomization = canRandomizeFullWeek(subscriptionAccess);
  const currentHouseholdId = user?.activeHouseholdId || user?.householdId || null;
  const currentHouseholdKey = currentHouseholdId ? String(currentHouseholdId) : "__no_household__";
  const weekScope = `${currentHouseholdKey}:${weekStart}:${selectedMealType}`;
  const weekScopeRef=useRef(weekScope);
  useLayoutEffect(()=>{
    weekScopeRef.current=weekScope;
    setWeekDeleteConfirmOpen(false);
    setWeekDeleteStatus(null);
  },[weekScope]);
  const dishesReadyForCurrentHousehold = !dishesLoading && dishesLoadedForHouseholdKey === currentHouseholdKey;
  const weekendOptionState = useMemo(() => {
    const saturdayDate = addDaysToISO(weekStart, OPTIONAL_WEEKEND_DAY_OFFSETS.saturday);
    const sundayDate = addDaysToISO(weekStart, OPTIONAL_WEEKEND_DAY_OFFSETS.sunday);
    const hasSaturday = visibleDayKeySet.has(saturdayDate);
    const hasSunday = visibleDayKeySet.has(sundayDate);
    return {
      saturdayDate,
      sundayDate,
      hasSaturday,
      hasSunday,
      availableDays: [
        !hasSaturday ? "saturday" : null,
        !hasSunday ? "sunday" : null
      ].filter(Boolean)
    };
  }, [visibleDayKeySet, weekStart]);

  const getCurrentHouseholdId = useCallback(() => {
    return userRef.current?.activeHouseholdId || userRef.current?.householdId || null;
  }, []);

  const refreshCurrentDishes = useCallback(async () => {
    const householdIdAtRequest = getCurrentHouseholdId();
    const householdKeyAtRequest = householdIdAtRequest ? String(householdIdAtRequest) : "__no_household__";
    const dinnerQuery = selectedMealType === "dinner" ? "true" : "false";
    setDishesLoading(true);
    try {
      const dishesData = await apiSync(`/api/kitchen/dishes?isDinner=${dinnerQuery}`);
      setDishes(dishesData.dishes || []);
      setDishesLoadedForHouseholdKey(householdKeyAtRequest);
      return dishesData.dishes || [];
    } catch (error) {
      setDishesLoadedForHouseholdKey("");
      throw error;
    } finally {
      setDishesLoading(false);
    }
  }, [getCurrentHouseholdId, selectedMealType]);

  const askIngredientChoice = useCallback(({ dayKey, dishName, count }) => {
    return new Promise((resolve) => {
      if (shoppingChoiceResolverRef.current) {
        shoppingChoiceResolverRef.current(null);
      }
      shoppingChoiceResolverRef.current = resolve;
      setIngredientChoiceDialog({
        dayKey,
        dishName: String(dishName || "").trim(),
        count
      });
    });
  }, []);

  const handleConfirmWeekRandomize = useCallback(async (mode = "all", packId = null, days = safeDays) => {
    if (!canUseFullWeekRandomization) {
      setWeekNotice({
        type: "error",
        message: subscriptionsEnabled === true
          ? "La propuesta de menú semanal está incluida en Pro y Premium."
          : "No se pudo generar el menú semanal."
      });
      return;
    }
    const targetWeek = weekStartRef.current;
    setWeekRandomizing(true);
    setWeekNotice(null);
    try {
      const reqBody = { overwriteAll: false, mealType: selectedMealType, both: mode === "both" };
      // Weekly proposals can include both meals. Only pending dinner slots need a decision.
      const includesDinners = (selectedMealType === "dinner" || mode === "both")
        && days.some(day => dayMealType(day) === "dinner"
          && day.date?.slice(0, 10) >= localDay() && !day.mainDishId && !day.isLeftovers);
      if (includesDinners) {
        const include = ingredientPolicy === "ask"
          ? await askIngredientChoice({dishName: "Cenas de la semana", count: null})
          : ingredientPolicy === "always";
        if (include === null || targetWeek !== weekStartRef.current) return;
        reqBody.includeMainIngredients = include;
      }
      if (mode === "mine") reqBody.myDishesOnly = true;
      if (mode === "catalog" && packId) reqBody.packId = packId;
      const data = await apiSync(`/api/kitchen/weeks/${targetWeek}/randomize`, {
        method: "POST",
        body: JSON.stringify(reqBody)
      });
      if (data.targetCount === 0) {
        if (weekStartRef.current === targetWeek) {
          setWeekNotice({ type: "info", message: "No quedan días por completar desde hoy. Puedes editar los días anteriores a mano." });
        }
        return;
      }
      if (data.assignedCount > 0) notifyWeekly("week_randomized", { randomizedWeekStart: targetWeek });
      if (weekStartRef.current !== targetWeek) return;
      setPlan(data.plan || null);
      setShoppingIssue(data.warning ? targetWeek : null);
      setProposal({ week: targetWeek, version: data.plan?.updatedAt, rows: data.explanations || [] });
      if (data.assignedCount > 0) emitOnboardingEvent(ONBOARDING_EVENTS.DAY_RANDOMIZED);
      const warningMessages = Array.isArray(data.warnings)
        ? data.warnings.filter((item) => String(item || "").trim())
        : [];
      const warningCodes = Array.isArray(data.warningCodes)
        ? data.warningCodes.filter((item) => String(item || "").trim())
        : [];
      const hasWarnings = warningMessages.length > 0;
      const hasOnlySpecialWarning = warningCodes.includes("only_special_excluded");
      if (warningCodes.includes("missing_diners")) {
        setWeekNotice({ type: "error", message: warningMessages.join(" ") });
      } else if (data.insufficient) {
        const message = hasOnlySpecialWarning
          ? "No hay platos disponibles para elegir al azar (los platos especiales están excluidos)."
          : hasWarnings
          ? `No hay suficientes platos para completar todos los días sin repetir. ${warningMessages.join(" ")}`
          : "No hay suficientes platos para completar todos los días sin repetir.";
        setWeekNotice({ type: "error", message });
      } else if (hasWarnings) {
        setWeekNotice({ type: "error", message: warningMessages.join(" ") });
      } else {
        window.setTimeout(() => {
          (data.plan?.days || []).forEach((day) => {
            const dKey = day?.date?.slice(0, 10);
            if (dKey) triggerAssignmentFeedback(dKey);
          });
        }, 60);
      }
    } catch (err) {
      if (weekStartRef.current !== targetWeek) return;
      if (isWeekRandomizationUnavailableError(err)) {
        setWeekNotice({
          type: "error",
          message: subscriptionsEnabled === true
            ? "La propuesta de menú semanal está incluida en Pro y Premium."
            : "No se pudo generar el menú semanal."
        });
        return;
      }
      setWeekNotice({
        type: "error",
        message: err.message || "No se pudo generar el menú semanal."
      });
    } finally {
      setWeekRandomizing(false);
    }
  }, [askIngredientChoice, ingredientPolicy, canUseFullWeekRandomization, selectedMealType, subscriptionsEnabled, user, safeDays]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConfirmWeekDelete = useCallback(async () => {
    if (!isOwnerAdmin || weekDeleteBusy || weekendBusy || weekRandomizing || weekMutationLock.current || weekScopeRef.current !== weekScope) return;
    weekMutationLock.current = true;
    const targetWeek = weekStart;
    setWeekDeleteBusy(true);
    setWeekNotice(null);
    setWeekDeleteStatus(null);
    setLoadError("");
    try {
      const data = await apiSync(`/api/kitchen/weeks/${targetWeek}/reset`, {
        method: "POST",
        body: JSON.stringify({ mealType: selectedMealType })
      });
      if (weekScopeRef.current !== weekScope) return;
      setPlan(data?.plan || null);
      setWeekDeleteConfirmOpen(false);
      setWeekDeleteStatus({
        type: "success",
        message: `Planificación semanal de ${selectedMealType === "dinner" ? "cenas" : "comidas"} borrada`,
        undoSnapshot: data?.undoSnapshot,
        undoVersion: data?.undoVersion,
        targetWeek,
        mealType: selectedMealType
      });
    } catch (err) {
      if (weekScopeRef.current !== weekScope) return;
      setWeekDeleteStatus({
        type: "error",
        message: err.message || "No se pudo borrar la semana."
      });
    } finally {
      weekMutationLock.current = false;
      setWeekDeleteBusy(false);
    }
  }, [isOwnerAdmin, selectedMealType, weekDeleteBusy, weekendBusy, weekRandomizing, weekStart, weekScope]);

  const handleUndoWeekDelete = useCallback(async () => {
    const pending = weekDeleteStatus;
    if (!pending?.undoSnapshot || pending.targetWeek !== weekStart || weekMutationLock.current) return;
    weekMutationLock.current = true;
    setWeekDeleteBusy(true);
    try {
      const data = await apiSync(`/api/kitchen/weeks/${pending.targetWeek}/reset/undo`, {
        method: "POST",
        body: JSON.stringify({ snapshot: pending.undoSnapshot, expectedVersion: pending.undoVersion })
      });
      if (weekScopeRef.current !== weekScope) return;
      setPlan(data?.plan || null);
      setWeekDeleteStatus({ type: "success", message: "Planificación restaurada" });
    } catch (err) {
      if (weekScopeRef.current !== weekScope) return;
      setWeekDeleteStatus({ type: "error", message: err.message || "No se pudo deshacer el borrado." });
    } finally {
      weekMutationLock.current = false;
      setWeekDeleteBusy(false);
    }
  }, [weekDeleteStatus, weekScope, weekStart]);

  useEffect(() => {
    if (!weekDeleteStatus || weekDeleteStatus.type === "error") return undefined;
    const timer = window.setTimeout(() => setWeekDeleteStatus(null), weekDeleteStatus.undoSnapshot ? 8000 : 3000);
    return () => window.clearTimeout(timer);
  }, [weekDeleteStatus]);

  const closeRandomizeMenu = useCallback(() => {
    setRandomizeMenuOpen(false);
    setRandomizeDayContext(null);
    setCatalogPickerOpen(false);
    setRandomizeCatalogPanelOpen(false);
    setSelectedCatalogPackId("");
  }, []);

  const loadInstalledPacks = useCallback(async () => {
    setInstalledPacksStatus("loading");
    setInstalledPacksError("");
    try {
      const data = await apiSync("/api/kitchen/catalog/packs");
      const all = Array.isArray(data?.packs) ? data.packs : (Array.isArray(data) ? data : []);
      setInstalledPacks(all.filter((p) => p.installed || p.isInstalled || p.status === "installed" || p.entitlement?.installed));
      setInstalledPacksStatus("success");
    } catch (error) {
      setInstalledPacks([]);
      setInstalledPacksError(error?.message || "No se pudieron cargar tus colecciones");
      setInstalledPacksStatus("error");
    }
  }, []);

  const openRandomizeMenu = useCallback((dayCtx = null) => {
    setRandomizeDayContext(dayCtx);
    setRandomizeCatalogPanelOpen(false);
    setSelectedCatalogPackId("");
    setRandomizeMenuOpen((prev) => (dayCtx ? true : !prev));
  }, []);

  useEffect(() => {
    if (!location.state?.suggestMenu || loading || !dishesReadyForCurrentHousehold) return;
    if (canShowWeekRandomize && canUseFullWeekRandomization) setRandomizeMenuOpen(true);
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location, loading, dishesReadyForCurrentHousehold, canShowWeekRandomize, canUseFullWeekRandomization, navigate]);

  const openCatalogRandomizePanel = useCallback(() => {
    setRandomizeCatalogPanelOpen(true);
    setSelectedCatalogPackId("");
    if (installedPacksStatus === "idle" || installedPacksStatus === "error") {
      loadInstalledPacks();
    }
  }, [installedPacksStatus, loadInstalledPacks]);

  const loadData = async () => {
    const requestSeq = loadRequestSeqRef.current + 1;
    loadRequestSeqRef.current = requestSeq;
    const householdIdAtRequest = user?.activeHouseholdId || user?.householdId || null;
    const householdKeyAtRequest = householdIdAtRequest ? String(householdIdAtRequest) : "__no_household__";
    // Capture navigation direction before async work; navigation sets this in selectWeek
    const navDir = weekDirRef.current;
    weekDirRef.current = null;
    const isFirstLoad = !hasEverLoadedRef.current;

    if (!user || isDiodGlobalMode) {
      setLoading(false);
      setDishesLoading(false);
      setIsNavLoading(false);
      setWeekNotice(null);
      setSubscriptionPlan("basic");
      setIngredientPolicy("ask");
      setPlan(null);
      setDishes([]);
      setUsers([]);
      setDishesLoadedForHouseholdKey("");
      return;
    }

    setLoadError("");
    setWeekNotice(null);

    if (isFirstLoad) {
      // Initial app load: show skeleton, clear everything
      setLoading(true);
      setDishesLoading(true);
      setPlan(null);
      setDishes([]);
      setDishesLoadedForHouseholdKey("");
    } else {
      // Week navigation: keep old content visible, show progress bar
      if (!narrowHeader || !queryClient.getQueryData(planningQuery(weekStart, user).queryKey)) setIsNavLoading(true);
    }

    try {
      const dinnerQuery = selectedMealType === "dinner" ? "true" : "false";
      const [planData, dishesData, usersData, householdData] = await Promise.all([
        fetchCached({ ...planningQuery(weekStart, user), ...(narrowHeader ? { staleTime: 30_000 } : {}) }),
        fetchCached(dishesQuery(dinnerQuery, user)),
        fetchCached(membersQuery(user)),
        fetchCached({ ...userQuery(user?.id, user), staleTime: 0 })
      ]);
      if (requestSeq !== loadRequestSeqRef.current) return;
      setPlan(planData.plan || null);
      if (narrowHeader) {
        const arrival = mobileWeekArrival.current;
        const actualDays = (planData.plan?.days || []).filter(day => dayMealType(day) === selectedMealType);
        if (arrival?.week === weekStart && arrival.last && selectedDayRef.current === arrival.initialDay && actualDays.length) {
          const target = actualDays.at(-1).date.slice(0, 10);
          pendingMobileWeekDay.current = { week: weekStart, last: true };
          selectedDayRef.current = target;
          setSelectedDay(target);
          setActiveIndex(actualDays.length - 1);
        }
        if (arrival?.week === weekStart) mobileWeekArrival.current = null;
      }
      setDishes(dishesData.dishes || []);
      setDishesLoadedForHouseholdKey(householdKeyAtRequest);
      setUsers(usersData.users || []);
      setDinnersEnabled(Boolean(householdData?.household?.dinnersEnabled));
      setWeekendsEnabledByDefault(Boolean(householdData?.household?.weekendsEnabledByDefault));
      setIngredientPolicy(householdData?.household?.dinnersIncludeInShopping ? "always" : householdData?.household?.ingredientPolicy === "never" ? "never" : "ask");
      setSubscriptionPlan(String(householdData?.household?.subscriptionPlan || "basic").toLowerCase());
      setHouseholdPlanSource(String(householdData?.household?.planSource || ""));
      setHouseholdBetaProActive(Boolean(householdData?.household?.betaProActive));
      hasEverLoadedRef.current = true;
      // Trigger slide-in animation for week navigation (not on initial load)
      if (!isFirstLoad && navDir && !narrowHeader) {
        setIsNavLoading(false);
        setContentSlideClass(navDir === "next" ? "slide-from-right" : "slide-from-left");
      } else if (!isFirstLoad) {
        setIsNavLoading(false);
      }
    } catch (err) {
      if (requestSeq !== loadRequestSeqRef.current) return;
      setPlan(null);
      setLoadError(err.message || "No se pudo cargar la semana.");
      setIsNavLoading(false);
      setContentSlideClass("");
    } finally {
      if (requestSeq !== loadRequestSeqRef.current) return;
      if (isFirstLoad) {
        setLoading(false);
        setDishesLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [user, weekStart, isOwnerAdmin, isDiodGlobalMode, selectedMealType]);

  useEffect(() => {
    if (!narrowHeader || !user || isDiodGlobalMode) return;
    for (const offset of [-7, 7]) {
      void queryClient.prefetchQuery({ ...planningQuery(addDaysToISO(weekStart, offset), user), staleTime: 30_000 });
    }
  }, [narrowHeader, user, weekStart, isDiodGlobalMode]);

  useEffect(() => {
    const requestedWeek = normalizeWeekParam(searchParams.get("week"), "");
    if (narrowHeader && mobileUrlWeek.current) {
      if (requestedWeek !== mobileUrlWeek.current) return;
      mobileUrlWeek.current = null;
    }
    if (!requestedWeek || requestedWeek === weekStart || mondayOf(searchParams.get("date"))) return;
    setWeekStart(requestedWeek);
  }, [searchParams, setWeekStart, weekStart, narrowHeader]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    weekStartRef.current = weekStart;
  }, [weekStart]);

  useEffect(() => {
    if (!randomizeMenuOpen || randomizeDayContext) return undefined;
    const wrapper = weekRandomizeRef.current;
    const panel = wrapper?.querySelector(".kitchen-randomize-accordion-shell");
    const alignPanel = () => {
      if (!panel) return;
      const { right } = wrapper.getBoundingClientRect();
      const end = Math.min(window.innerWidth - 16, Math.max(right, panel.offsetWidth + 16));
      panel.style.right = `${right - end}px`;
    };
    alignPanel();
    window.addEventListener("resize", alignPanel);
    const handlePointerDown = (event) => {
      if (weekRandomizing) return;
      if (weekRandomizeRef.current?.contains(event.target)) return;
      closeRandomizeMenu();
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !weekRandomizing) {
        closeRandomizeMenu();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", alignPanel);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeRandomizeMenu, randomizeDayContext, randomizeMenuOpen, weekRandomizing]);

  useEffect(() => {
    dishesRef.current = dishes;
  }, [dishes]);

  useEffect(() => {
    visibleDaysRef.current = visibleDays;
  }, [visibleDays]);

  useEffect(() => {
    if (!weekNotice) return undefined;
    const timer = window.setTimeout(() => {
      setWeekNotice(null);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [weekNotice]);

  useEffect(() => () => {
    Object.values(assignmentFeedbackTimers.current).forEach((timer) => {
      window.clearTimeout(timer);
    });
  }, []);

  useEffect(() => {
    if (!isDiodGlobalMode) return;
    setCategories([]);
  }, [isDiodGlobalMode]);

  const loadCategories = async () => {
    if (isDiodGlobalMode) return;
    try {
      const data = await apiSync("/api/categories");
      setCategories(data.categories || []);
    } catch (err) {
      setLoadError(err.message || "No se pudieron cargar las categorías.");
    }
  };

  useEffect(() => {
    loadCategories();
  }, [isDiodGlobalMode]);

  const loadDishCategories = async () => {
    try {
      const data = await apiSync("/api/kitchen/dish-categories");
      setDishCategories(data.categories || []);
    } catch (err) {
      setLoadError(err.message || "No se pudieron cargar las categorías de plato.");
    }
  };

  useEffect(() => {
    loadDishCategories();
  }, []);

  useEffect(() => {
    const onCatalogInvalidated = () => {
      void loadCategories();
    };
    window.addEventListener("kitchen:catalog-invalidated", onCatalogInvalidated);
    return () => window.removeEventListener("kitchen:catalog-invalidated", onCatalogInvalidated);
  }, [isDiodGlobalMode]);

  const userMap = useMemo(() => {
    const map = new Map();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  const fetchIngredientMatch = useCallback(async (canonicalName) => {
    if (!canonicalName) return null;
    if (ingredientCache.current.has(canonicalName)) {
      return ingredientCache.current.get(canonicalName);
    }
    try {
      const data = await apiSync(`/api/kitchenIngredients?q=${encodeURIComponent(canonicalName)}`);
      const match = (data.ingredients || []).find((item) => item.canonicalName === canonicalName);
      ingredientCache.current.set(canonicalName, match || null);
      return match || null;
    } catch (err) {
      return null;
    }
  }, []);

  const resolveIngredients = useCallback(
    async (ingredients = []) => {
      const resolved = await Promise.all(
        ingredients.map(async (item) => {
          const displayName = String(item?.displayName || "").trim();
          const canonicalName = String(
            item?.canonicalName || normalizeIngredientName(displayName)
          ).trim();
          const match = await fetchIngredientMatch(canonicalName);
          const ingredientId = item?.ingredientId || match?._id;
          return {
            ingredientId,
            displayName,
            canonicalName,
            category: match?.categoryId || null,
            status: ingredientId ? "resolved" : "pending"
          };
        })
      );
      return resolved.filter((entry) => entry.displayName);
    },
    [fetchIngredientMatch]
  );

  const scrollCarouselToDay = useCallback((targetDayKey, behavior = "smooth") => {
    if (!targetDayKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) behavior = "instant";
    const element = carouselRef.current;
    const targetNode = dayRefs.current.get(targetDayKey) || document.getElementById(`daycard-${targetDayKey}`);
    if (!targetNode) return;
    const canCarousel = element && element.scrollWidth > element.clientWidth + 1;

    if (canCarousel) {
      const targetLeft = targetNode.offsetLeft - element.offsetLeft;
      const centeredLeft = targetLeft - Math.max(0, (element.clientWidth - targetNode.offsetWidth) / 2);
      element.scrollTo({
        left: Math.max(0, centeredLeft),
        behavior
      });
      return;
    }

    targetNode.scrollIntoView({ behavior, block: "start", inline: "nearest" });
  }, []);

  useEffect(() => {
    if (!visibleDays.length) {
      return;
    }
    let active = true;
    const loadExtras = async () => {
      const resolved = await Promise.all(
        visibleDays.map(async (day) => {
          if (!day?.date) {
            return ["", []];
          }
          const key = day.date.slice(0, 10);
          const items = await resolveIngredients(day.ingredientOverrides || []);
          return [key, items];
        })
      );
      if (!active) return;
      setExtraIngredientsByDay((prev) => {
        const next = { ...prev };
        resolved.forEach(([key, items]) => {
          if (!key) return;
          next[key] = items;
        });
        return next;
      });
    };
    loadExtras();
    return () => {
      active = false;
    };
  }, [visibleDays, resolveIngredients]);

  useLayoutEffect(() => {
    if (!narrowHeader || !visibleDays.length) return;
    const pending = pendingMobileWeekDay.current;
    const tap = pendingMobileDayTap.current;
    if (pending || tap?.week === weekStart) {
      if (pending && mondayOf(visibleDays[0]?.date?.slice(0, 10)) !== pending.week) return;
      const target = pending
        ? (pending.last ? visibleDays.at(-1) : visibleDays[0])
        : visibleDays.find(day => day.date?.slice(0, 10) === tap.key);
      if (!target) {
        pendingMobileDayTap.current = null;
        if (mobileWeekAnchor.current === tap) mobileWeekAnchor.current = null;
        return;
      }
      const key = target.date.slice(0, 10);
      pendingMobileWeekDay.current = null;
      pendingMobileDayTap.current = null;
      selectedDayRef.current = key;
      setSelectedDay(key);
      setActiveIndex(visibleDays.indexOf(target));
      const element = carouselRef.current;
      const targetNode = dayRefs.current.get(key);
      const firstNode = dayRefs.current.get(visibleDays[0].date.slice(0, 10));
      if (element && targetNode && firstNode) {
        const left = Math.max(0, targetNode.offsetLeft - firstNode.offsetLeft);
        const anchor = { week: weekStart, key };
        mobileWeekAnchor.current = anchor;
        const previousSnap = element.style.scrollSnapType;
        const previousBehavior = element.style.scrollBehavior;
        element.style.scrollSnapType = "none";
        element.style.scrollBehavior = "auto";
        element.scrollTo({ left, behavior: "instant" });
        requestAnimationFrame(() => {
          if (carouselRef.current !== element) {
            if (mobileWeekAnchor.current === anchor) mobileWeekAnchor.current = null;
            return;
          }
          element.scrollTo({ left, behavior: "instant" });
          element.style.scrollSnapType = previousSnap;
          element.style.scrollBehavior = previousBehavior;
          if (mobileWeekAnchor.current === anchor) mobileWeekAnchor.current = null;
        });
        if (!pending && tap?.motion && dayTapMotionRef.current === tap.motion) {
          const motion = tap.motion;
          motion.animations.forEach(animation => animation.cancel());
          const selectedTab = weekControlsRef.current?.querySelector(".kitchen-weekday-tab.is-active");
          const displacement = 44 * motion.direction;
          motion.animations = [element.animate([
            { transform: `translateX(${displacement}px) scale(.98)`, opacity: .35 },
            { transform: "translateX(0) scale(1)", opacity: 1 }
          ], { duration: 260, easing: "cubic-bezier(.22,.75,.3,1)" })];
          if (selectedTab) motion.animations.push(selectedTab.animate([
            { transform: `translateX(${6 * motion.direction}px)`, opacity: .7 },
            { transform: "translateX(0)", opacity: 1 }
          ], { duration: 200, easing: "cubic-bezier(.22,.75,.3,1)" }));
          motion.timer = setTimeout(() => {
            if (dayTapMotionRef.current === motion) cancelDayTapMotion();
          }, 270);
        }
      } else {
        scrollCarouselToDay(key, "instant");
      }
    }
  }, [narrowHeader, visibleDays, weekStart, selectedDay, scrollCarouselToDay, cancelDayTapMotion]);

  useEffect(() => {
    if (!visibleDays.length) return;
    const todayKey = localDay();
    const fallbackDay = visibleDays[0]?.date?.slice(0, 10) || "";
    const todayIndex = visibleDays.findIndex((day) => day.date?.slice(0, 10) === todayKey);
    const containsToday = todayIndex !== -1;

    if (!hasInitializedRef.current || pendingJumpToCurrentRef.current) {
      const nextDay = containsToday ? todayKey : fallbackDay;
      setSelectedDay(nextDay);
      const targetIndex = containsToday && todayIndex >= 0 ? todayIndex : 0;
      setActiveIndex(targetIndex);
      requestAnimationFrame(() => {
        scrollCarouselToDay(nextDay, pendingJumpToCurrentRef.current ? "smooth" : "auto");
      });
      pendingJumpToCurrentRef.current = false;
      hasInitializedRef.current = true;
      return;
    }

    setSelectedDay((prev) => {
      if (prev && visibleDays.some((day) => day.date?.slice(0, 10) === prev)) {
        return prev;
      }
      return fallbackDay;
    });
  }, [scrollCarouselToDay, visibleDays, weekStart]);

  useEffect(() => {
    selectedDayRef.current = selectedDay;
  }, [selectedDay]);

  useEffect(() => {
    editingDayKeyRef.current = Object.keys(editingDays).find(Boolean) || "";
  }, [editingDays]);

  const dayKeys = useMemo(
    () => visibleDays.map((day) => day?.date?.slice(0, 10)).filter(Boolean),
    [visibleDays]
  );
  const dishMap = useMemo(() => {
    const map = new Map();
    dishes.forEach((dish) => {
      if (dish?._id) map.set(dish._id, dish);
      if (dish?.masterId) map.set(String(dish.masterId), dish);
    });
    return map;
  }, [dishes]);
  const dishCategoryMap = useMemo(() => {
    const map = new Map();
    dishCategories.forEach((category) => {
      if (category?._id) map.set(String(category._id), category);
    });
    return map;
  }, [dishCategories]);
  const todayDateKey = localDay();
  const showCookTiming = useMemo(() => {
    if (!visibleDays.length) {
      return false;
    }
    const [first] = visibleDays;
    return visibleDays.some((day) => day.cookTiming !== first.cookTiming);
  }, [visibleDays]);

  useEffect(() => {
    const element = carouselRef.current;
    if (!element) return;

    const updateControls = () => {
      const shouldShow = element.scrollWidth > element.clientWidth + 1;
      setShowCarouselControls(shouldShow);
    };

    updateControls();
    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateControls);
      observer.observe(element);
    }
    window.addEventListener("resize", updateControls);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateControls);
    };
  }, [dayKeys.length, narrowHeader ? weekStart : null]);

  useEffect(() => {
    const element = carouselRef.current;
    if (!element || !dayKeys.length) return;

    let frame = null;
    const handleScroll = () => {
      if (frame) {
        cancelAnimationFrame(frame);
      }
      frame = requestAnimationFrame(() => {
        if (pendingMobileWeekDay.current || mobileWeekAnchor.current || (narrowHeader && (weekStartRef.current !== weekStart || element !== carouselRef.current))) return;
        const elementRect = element.getBoundingClientRect();
        const center = elementRect.left + elementRect.width / 2;
        let closestIndex = 0;
        let closestDistance = Number.POSITIVE_INFINITY;
        dayKeys.forEach((key, index) => {
          const node = dayRefs.current.get(key);
          if (!node) return;
          const nodeRect = node.getBoundingClientRect();
          const nodeCenter = nodeRect.left + nodeRect.width / 2;
          const distance = Math.abs(center - nodeCenter);
          if (distance < closestDistance) {
            closestDistance = distance;
            closestIndex = index;
          }
        });
        const nextKey = dayKeys[closestIndex];
        setActiveIndex(closestIndex);
        if (nextKey && nextKey !== selectedDayRef.current) {
          setSelectedDay(nextKey);
        }
      });
    };

    element.addEventListener("scroll", handleScroll, { passive: true });
    const handleScrollEnd = () => {
      if (!window.matchMedia("(max-width: 767px)").matches || pendingMobileWeekDay.current) return;
      const key = selectedDayRef.current;
      if (key && key !== lastHapticDay.current) navigator.vibrate?.(7);
      lastHapticDay.current = key;
    };
    element.addEventListener("scrollend", handleScrollEnd);
    handleScroll();
    return () => {
      element.removeEventListener("scroll", handleScroll);
      element.removeEventListener("scrollend", handleScrollEnd);
      if (frame) {
        cancelAnimationFrame(frame);
      }
    };
  }, [dayKeys, narrowHeader, weekStart]);

  useEffect(() => {
    if (!dayKeys.length) {
      if (activeIndex !== 0) {
        setActiveIndex(0);
      }
      return;
    }
    const selectedIndex = selectedDay ? dayKeys.indexOf(selectedDay) : -1;
    const nextIndex = selectedIndex >= 0 ? selectedIndex : Math.min(activeIndex, dayKeys.length - 1);
    if (nextIndex !== activeIndex) {
      setActiveIndex(nextIndex);
    }
  }, [activeIndex, dayKeys, selectedDay]);

  function normalizeCookUserId(value) {
    if (value === undefined || value === null || value === "") return null;
    return String(value);
  }

  const updateDay = async (day, updates, options = {}) => {
    if (pastLocked(day.date.slice(0,10))) { setWeekNotice({type:"error",message:"Habilita la edición del día pasado antes de cambiarlo."}); return false; }
    const targetWeekStart = options.weekStart || weekStartRef.current;
    const dayKey = day.date.slice(0, 10);
    const editingDayKey = editingDayKeyRef.current;
    const shouldKeepPersistedCook = !options.undo &&
      editingDayKey === dayKey
      && !Object.prototype.hasOwnProperty.call(updates || {}, "cookUserId");
    const requestUpdates = shouldKeepPersistedCook
      ? {
          ...updates,
          // Prefer draft cook (set by startEditingDay) over persisted (which may be null after a delete)
          cookUserId: normalizeCookUserId(
            Object.prototype.hasOwnProperty.call(draftCookUserByDay, dayKey)
              ? draftCookUserByDay[dayKey]
              : Object.prototype.hasOwnProperty.call(persistedCookUserByDay, dayKey)
                ? persistedCookUserByDay[dayKey]
                : day?.cookUserId
          )
        }
      : updates;
    setDayErrors((prev) => ({ ...prev, [dayKey]: "" }));
    setDayStatus((prev) => ({ ...prev, [dayKey]: "saving" }));

    // Optimistic: reflect plain field updates on the visible plan right away;
    // the server payload below stays canonical. Structural changes (removeDay)
    // and updates targeting a non-visible week wait for the response.
    const mealType = dayMealType(day);
    const previousPlan = plan;
    const canPatchLocally =
      targetWeekStart === weekStartRef.current
      && !requestUpdates?.removeDay
      && Array.isArray(previousPlan?.days);
    if (canPatchLocally) {
      setPlan((prev) => {
        if (!Array.isArray(prev?.days)) return prev;
        return {
          ...prev,
          days: prev.days.map((entry) => (
            entry?.date === day.date && dayMealType(entry) === mealType
              ? { ...entry, ...requestUpdates }
              : entry
          ))
        };
      });
    }
    try {
      const write = requestUpdates.isLeftovers || (day.isLeftovers && requestUpdates.isLeftovers === false) ? saveLeftovers : apiSync;
      const data = await write(`/api/kitchen/weeks/${targetWeekStart}/day/${day.date.slice(0, 10)}?mealType=${mealType}`, {
        method: "PUT",
        body: JSON.stringify({ ...requestUpdates, mealType })
      });
      if (targetWeekStart === weekStartRef.current) {
        setPlan(data.plan);
        setShoppingIssue(data.warning ? targetWeekStart : null);
        if (!options.undo && day.mainDishId && !day.isLeftovers && requestUpdates.mainDishId &&
            requestUpdates.mainDishId !== day.mainDishId && data.plan?.updatedAt) {
          setUndoDish({ dayKey, mealType, updatedAt: data.plan.updatedAt, planId: data.plan._id,
            fields: { mainDishId: day.mainDishId, baseIngredientExclusions: day.baseIngredientExclusions || [],
              includeMainIngredients: day.includeMainIngredients, expectedPlanUpdate: data.plan.updatedAt } });
        }
      }
      setDayStatus((prev) => ({ ...prev, [dayKey]: write === saveLeftovers ? "" : "saved" }));
      if (saveTimers.current[dayKey]) {
        clearTimeout(saveTimers.current[dayKey]);
      }
      saveTimers.current[dayKey] = window.setTimeout(() => {
        setDayStatus((prev) => ({ ...prev, [dayKey]: "" }));
      }, 2000);
      // Guided onboarding: real assignment success — distinguishes manual pick
      // from randomize via options.source so each tour step gets its own event.
      // detail carries dish id + name so entity-scoped steps (program "Pollo
      // al horno") can match the exact dish the user picked.
      if ("mainDishId" in requestUpdates && requestUpdates.mainDishId) {
        const assignedDish = (dishesRef.current || []).find(
          (d) => String(d._id) === String(requestUpdates.mainDishId)
        );
        emitOnboardingEvent(
          options.source === "random" ? ONBOARDING_EVENTS.DAY_RANDOMIZED : ONBOARDING_EVENTS.DISH_SELECTED,
          { dishId: String(requestUpdates.mainDishId), dishName: assignedDish?.name || "" }
        );
      }
      // Onboarding: trigger plan_meal when a lunch dish is assigned (meals only, not dinners)
      if ("mainDishId" in requestUpdates && requestUpdates.mainDishId && mealType === "lunch") {
        notifyOnboarding("plan_meal");
        notifyWeekly("meal_planned", { weekStart, dishId: requestUpdates.mainDishId });
        const allDays = data.plan?.days || [];
        const filledWeekdays = allDays.filter((d) => dayMealType(d) === "lunch" && d.mainDishId);
        if (filledWeekdays.length >= 5) {
          notifyOnboarding("plan_full_week");
          notifyWeekly("full_week_planned", { weekStart });
        }
      }
      // Weekly challenge: dinner slot filled
      if ("mainDishId" in requestUpdates && requestUpdates.mainDishId && mealType === "dinner") {
        notifyWeekly("dinner_planned", { weekStart });
      }
      if (options.returnErrorObject) {
        return { plan: data.plan, error: null };
      }
      return data.plan;
    } catch (err) {
      if (canPatchLocally && targetWeekStart === weekStartRef.current) {
        setPlan(previousPlan);
      }
      const message = err.message || "No se pudo actualizar el día.";
      setDayErrors((prev) => ({ ...prev, [dayKey]: message }));
      setDayStatus((prev) => ({ ...prev, [dayKey]: "error" }));
      if (options.returnErrorObject) {
        return { plan: null, error: err };
      }
      return null;
    }
  };

  const onAssignSelf = async (day, options = {}) => {
    const currentUserId = userRef.current?.id || userRef.current?._id;
    return updateDay(day, { cookUserId: currentUserId }, options);
  };

  const clearCookDraftState = (dayKey) => {
    setDraftCookUserByDay((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, dayKey)) return prev;
      const next = { ...prev };
      delete next[dayKey];
      return next;
    });
    setPersistedCookUserByDay((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, dayKey)) return prev;
      const next = { ...prev };
      delete next[dayKey];
      return next;
    });
  };

  const triggerAssignmentFeedback = useCallback((dayKey) => {
    if (!dayKey) return;
    if (assignmentFeedbackTimers.current[dayKey]) {
      window.clearTimeout(assignmentFeedbackTimers.current[dayKey]);
    }
    setAssignmentFeedbackByDay((prev) => ({
      ...prev,
      [dayKey]: { token: `${Date.now()}-${Math.random().toString(36).slice(2)}` }
    }));
    assignmentFeedbackTimers.current[dayKey] = window.setTimeout(() => {
      setAssignmentFeedbackByDay((prev) => {
        if (!Object.prototype.hasOwnProperty.call(prev, dayKey)) return prev;
        const next = { ...prev };
        delete next[dayKey];
        return next;
      });
      delete assignmentFeedbackTimers.current[dayKey];
    }, 550);
  }, []);

  const closeDayAssignmentState = useCallback((dayKey) => {
    if (!dayKey) return;
    setEditingDays((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, dayKey)) return prev;
      const next = { ...prev };
      delete next[dayKey];
      return next;
    });
    setAssigningDayKey((current) => (current === dayKey ? "" : current));
    setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
    setAddIngredientsOpen((prev) => ({ ...prev, [dayKey]: false }));
    clearCookDraftState(dayKey);
  }, []);

  const persistFinalCookAssignment = async (dayKey, reason = "explicit-save") => {
    const day = visibleDaysRef.current.find((entry) => entry?.date?.slice(0, 10) === dayKey);
    if (!day) {
      clearCookDraftState(dayKey);
      return true;
    }

    const previousPersistedCookUserId = normalizeCookUserId(
      Object.prototype.hasOwnProperty.call(persistedCookUserByDay, dayKey)
        ? persistedCookUserByDay[dayKey]
        : day?.cookUserId
    );
    const finalCookUserId = normalizeCookUserId(
      Object.prototype.hasOwnProperty.call(draftCookUserByDay, dayKey)
        ? draftCookUserByDay[dayKey]
        : previousPersistedCookUserId
    );

    if (previousPersistedCookUserId === finalCookUserId) {
      console.info("[kitchen][cook-finalize] push skipped", {
        dayKey,
        reason,
        previousPersistedCookUserId,
        finalCookUserId,
        skipReason: finalCookUserId ? "same-cook" : "no-cook"
      });
      clearCookDraftState(dayKey);
      return true;
    }

    const result = await updateDay(
      day,
      { cookUserId: finalCookUserId || null },
      { returnErrorObject: true }
    );

    if (result?.error) {
      console.info("[kitchen][cook-finalize] push skipped", {
        dayKey,
        reason,
        previousPersistedCookUserId,
        finalCookUserId,
        skipReason: "save-failed"
      });
      return false;
    }

    console.info("[kitchen][cook-finalize] final save persisted", {
      dayKey,
      reason,
      previousPersistedCookUserId,
      finalCookUserId,
      pushStatus: finalCookUserId ? "eligible" : "skipped-no-cook"
    });

    // Weekly challenge: a diner (non-self) was assigned as cook
    const currentUserId = user?.id || user?._id;
    if (finalCookUserId && currentUserId && String(finalCookUserId) !== String(currentUserId)) {
      notifyWeekly("diner_assigned_as_cook", { weekStart });
    }

    clearCookDraftState(dayKey);
    return true;
  };

  const removeDayAssignment = async (day) => {
    const dayKey = day.date.slice(0, 10);
    const result = await updateDay(day, {
      cookUserId: null,
      mainDishId: null,
      sideDishId: null,
      isLeftovers: false,
      leftoversSourceDate: null,
      leftoversSourceMealType: null,
      leftoversSourceDishId: null,
      ingredientOverrides: [],
      baseIngredientExclusions: [],
      removeDay: isOptionalWeekendDayKey(dayKey, weekStartRef.current)
    });
    if (result) {
      stopEditingDay(dayKey);
    }
    return result;
  };

  async function removeLeftovers(day) {
    const result = await updateDay(day,{isLeftovers:false});
    if (result?.updatedAt) setUndoDish({dayKey:day.date.slice(0,10),mealType:"dinner",
      updatedAt:result.updatedAt,planId:result._id,message:"Sobras quitadas",
      fields:{...snapshot(day),expectedPlanUpdate:result.updatedAt}});
  }

  const openAttendeeDialog = (day, editable) => {
    const dayKey = day?.date?.slice?.(0, 10);
    if (!dayKey) return;
    setAttendeeDialogDay(dayKey);
    setAttendeeDialogEditable(Boolean(editable));
    setAttendeeDialogBusy(false);
    setAttendeeDialogError("");
    setAttendeeDraftIds(resolveDayAttendees(day, users, dayMealType(day)));
    setAttendeeDraftExtraGuests(resolveDayExtraGuests(day));
  };

  const closeAttendeeDialog = () => {
    if (attendeeDialogBusy) return;
    setAttendeeDialogDay(null);
    setAttendeeDialogEditable(false);
    setAttendeeDraftIds([]);
    setAttendeeDraftExtraGuests(0);
    setAttendeeDialogError("");
  };

  const toggleAttendeeDraft = (memberId) => {
    const id = String(memberId || "");
    if (!id || !attendeeDialogEditable) return;
    setAttendeeDraftIds((prev) => (
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    ));
  };

  const saveAttendeeDialog = async () => {
    if (!attendeeDialogDay || attendeeDialogBusy || !attendeeDialogEditable) return;
    const day = visibleDaysRef.current.find((entry) => entry?.date?.slice(0, 10) === attendeeDialogDay);
    if (!day) {
      closeAttendeeDialog();
      return;
    }
    setAttendeeDialogBusy(true);
    setAttendeeDialogError("");
    const result = await updateDay(day, {
      attendeeIds: attendeeDraftIds,
      extraGuests: attendeeDraftExtraGuests
    }, { returnErrorObject: true });
    setAttendeeDialogBusy(false);
    if (result?.error) {
      setAttendeeDialogError(result.error.message || "No se pudieron guardar los comensales.");
      return;
    }
    closeAttendeeDialog();
  };

  const buildMainDishUpdatePayload = (day, nextMainDishId) => {
    const currentMainDishId = day?.mainDishId ? String(day.mainDishId) : "";
    const nextMainDishKey = nextMainDishId ? String(nextMainDishId) : "";
    if (currentMainDishId !== nextMainDishKey) {
      return {
        mainDishId: nextMainDishId || null,
        baseIngredientExclusions: []
      };
    }
    return { mainDishId: nextMainDishId || null };
  };

  const closeIngredientChoiceDialog = useCallback(() => {
    if (shoppingChoiceResolverRef.current) {
      shoppingChoiceResolverRef.current(null);
      shoppingChoiceResolverRef.current = null;
    }
    setIngredientChoiceDialog(null);
  }, []);

  const resolveIngredientChoice = useCallback((includeIngredients) => {
    if (shoppingChoiceResolverRef.current) {
      shoppingChoiceResolverRef.current(Boolean(includeIngredients));
      shoppingChoiceResolverRef.current = null;
    }
    setIngredientChoiceDialog(null);
  }, []);

  useEffect(() => {
    return () => {
      if (shoppingChoiceResolverRef.current) {
        shoppingChoiceResolverRef.current(null);
        shoppingChoiceResolverRef.current = null;
      }
    };
  }, []);

  const chooseInclusion = useCallback(async ({ day, dayKey, dishId, dishName, dish }) => {
    if (!dishId) return { proceed: true, include: false };
    if (dayMealType(day) !== "dinner") return { proceed: true, include: true };
    if (ingredientPolicy !== "ask") return { proceed: true, include: ingredientPolicy === "always" };
    const selected = dishMap.get(String(dishId)) || dish;
    const count = new Set((selected?.ingredients || []).map(item =>
      item.ingredientId || (item.canonicalName || item.displayName || item.name || "").trim().toLowerCase()
    )).size;
    const choice = await askIngredientChoice({ dayKey, dishName: dishName || selected?.name, count });
    return { proceed: choice !== null, include: choice };
  }, [askIngredientChoice, ingredientPolicy, dishMap]);

  const saveIngredientPolicy = async (include) => {
    const policy = include ? "always" : "never";
    await savePreference("/api/kitchen/household/preferences", {
      method: "PATCH", body: JSON.stringify({ ingredientPolicy: policy })
    });
    setIngredientPolicy(policy);
  };

  const applyMainDishSelection = useCallback(async (day, nextMainDishId, nextMainDishName = "", options = {}) => {
    const { closeOnSuccess = false, assignSelfIfUnassigned = false } = options;
    const dayKey = day?.date?.slice?.(0, 10);
    if (!dayKey) return null;
    const payload = buildMainDishUpdatePayload(day, nextMainDishId);
    if (assignSelfIfUnassigned && !day?.cookUserId && userRef.current && nextMainDishId) {
      payload.cookUserId = userRef.current?.id || userRef.current?._id || null;
    }
    const currentMainDishId = day?.mainDishId ? String(day.mainDishId) : "";
    const nextMainDishKey = nextMainDishId ? String(nextMainDishId) : "";
    {
      if (currentMainDishId !== nextMainDishKey) {
        const choice = await chooseInclusion({
          day,
          dayKey,
          dishId: nextMainDishId,
          dishName: nextMainDishName, dish: options.dish,
          target: "main"
        });
        if (!choice.proceed) return null;
        payload.includeMainIngredients = choice.include ?? false;
      } else if (!nextMainDishKey) {
        payload.includeMainIngredients = false;
      }
    }
    const result = await updateDay(day, payload);
    if (result && closeOnSuccess) {
      setMainDishQueries((prev) => ({ ...prev, [dayKey]: nextMainDishName || "" }));
      closeDayAssignmentState(dayKey);
      if (nextMainDishId) {
        triggerAssignmentFeedback(dayKey);
      }
    }
    return result;
  }, [chooseInclusion, closeDayAssignmentState, triggerAssignmentFeedback, updateDay]);

  const requestRemoveDayAssignment = (day) => {
    const dayKey = day?.date?.slice(0, 10);
    if (!dayKey) return;
    setDeleteDialogDay(dayKey);
  };

  const closeDeleteDialog = () => {
    if (deleteBusy) return;
    setDeleteDialogDay(null);
  };

  const confirmRemoveDayAssignment = async () => {
    if (!deleteDialogDay || deleteBusy) return;
    const day = visibleDaysRef.current.find((entry) => entry?.date?.slice(0, 10) === deleteDialogDay);
    if (!day) {
      closeDeleteDialog();
      return;
    }
    setDeleteBusy(true);
    try {
      const result = await removeDayAssignment(day);
      if (result) {
        setDeleteDialogDay(null);
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const moveDayAssignment = async (day, targetDate) => {
    if (pastLocked(day.date.slice(0,10)) || pastLocked(targetDate)) { setWeekNotice({type:"error",message:"Habilita la edición del día pasado antes de cambiarlo."}); return false; }
    const dayKey = day.date.slice(0, 10);
    if (!targetDate || targetDate === dayKey) return null;

    setDayErrors((prev) => ({ ...prev, [dayKey]: "" }));
    setDayStatus((prev) => ({ ...prev, [dayKey]: "saving" }));
    try {
      const mealType = dayMealType(day);
      const data = await apiSync(`/api/kitchen/weeks/${weekStart}/day/${dayKey}/move?mealType=${mealType}`, {
        method: "POST",
        body: JSON.stringify({ targetDate, mealType })
      });
      if (weekStart !== weekStartRef.current) return;
      setPlan(data.plan);
      setDayStatus((prev) => ({ ...prev, [dayKey]: "saved" }));
      setMoveTargetByDay((prev) => ({ ...prev, [dayKey]: "" }));
      stopEditingDay(dayKey);
      const targetIndex = Array.isArray(data?.plan?.days)
        ? data.plan.days.findIndex((entry) => {
          const key = entry?.date?.slice?.(0, 10)
            || (entry?.date ? new Date(entry.date).toISOString().slice(0, 10) : "");
          return key === targetDate;
        })
        : -1;
      setSelectedDay(targetDate);
      if (targetIndex >= 0) {
        setActiveIndex(targetIndex);
      }
      window.requestAnimationFrame(() => {
        if (targetIndex >= 0) {
          scrollCarouselToDay(targetDate, "smooth");
        }
      });
      return data.plan;
    } catch (err) {
      const message = err.message || "No se pudo mover la asignación del día.";
      setDayErrors((prev) => ({ ...prev, [dayKey]: message }));
      setDayStatus((prev) => ({ ...prev, [dayKey]: "error" }));
      return null;
    }
  };

  const startSwapDialog = (day) => {
    const dayKey = day.date.slice(0, 10);
    setSwapDialogDay(dayKey);
    setSwapTargetDate("");
  };
  const bindSwapDrag = useDaySwapDrag({
    canDrop: key => isOwnerAdmin && !swapBusy && !pastLocked(key) && visibleDays.some(day => day.date?.slice(0,10) === key),
    onDrop: async (source, target) => {
      const sourceDay = visibleDays.find(day => day.date?.slice(0,10) === source);
      if (!sourceDay || swapBusy || pastLocked(source)) return;
      setSwapBusy(true);
      try {
        const result = await moveDayAssignment(sourceDay, target);
        if (result && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) requestAnimationFrame(() => {
          dayRefs.current.get(target)?.animate?.([{opacity: .6, scale: ".97"}, {opacity: 1, scale: "1.015", offset: .7}, {opacity: 1, scale: "1"}], {duration: 340, easing: "cubic-bezier(.22,.78,.28,1)"});
        });
      } finally { setSwapBusy(false); }
    },
  });

  const closeSwapDialog = () => {
    if (swapBusy) return;
    setSwapDialogDay(null);
    setSwapTargetDate("");
  };

  const swapRef = useDialogFocus(Boolean(swapDialogDay), closeSwapDialog);
  const confirmSwapDay = async () => {
    if (!swapDialogDay || !swapTargetDate || swapBusy) return;
    const sourceDay = visibleDays.find((item) => item?.date?.slice(0, 10) === swapDialogDay);
    if (!sourceDay) {
      closeSwapDialog();
      return;
    }
    setSwapBusy(true);
    try {
      const result = await moveDayAssignment(sourceDay, swapTargetDate);
      if (result) { setSwapDialogDay(null); setSwapTargetDate(""); }
    } finally {
      setSwapBusy(false);
    }
  };

  const requestMoveDayAssignment = (day) => {
    const dayKey = day?.date?.slice?.(0, 10);
    if (!dayKey) return;
    setMoveDialogDay(dayKey);
    setMoveDialogBusy(false);
    setMoveTargetByDay((prev) => ({ ...prev, [dayKey]: prev[dayKey] || "" }));
  };

  const closeMoveDialog = () => {
    if (moveDialogBusy) return;
    setMoveDialogDay(null);
  };

  const confirmMoveDialog = async () => {
    if (!moveDialogDay || moveDialogBusy) return;
    const sourceDay = visibleDays.find((item) => item?.date?.slice(0, 10) === moveDialogDay);
    const targetDate = moveTargetByDay[moveDialogDay] || "";
    if (!sourceDay || !targetDate) return;

    setMoveDialogBusy(true);
    try {
      const result = await moveDayAssignment(sourceDay, targetDate);
      if (result) {
        setMoveDialogDay(null);
      }
    } finally {
      setMoveDialogBusy(false);
    }
  };

  const renderAssigneePicker = (day, dayKey, cookUser) => (
    <div
      className="kitchen-assignee-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setAssigneeOpen((prev) => ({ ...prev, [dayKey]: false }));
        }
      }}
    >
      <button
        type="button"
        className="kitchen-assignee-button"
        onClick={() =>
          setAssigneeOpen((prev) => ({ ...prev, [dayKey]: !prev[dayKey] }))
        }
        aria-haspopup="listbox"
        aria-expanded={assigneeOpen[dayKey] ? "true" : "false"}
      >
        <span className="kitchen-assignee-name">
          {cookUser?.displayName || "Sin asignar"}
        </span>
        <ChevronDownIcon width="11" height="11" />
      </button>
      {assigneeOpen[dayKey] ? (
        <div className="kitchen-suggestion-list is-scrollable kitchen-assignee-menu" role="listbox">
          <button
            className="kitchen-suggestion"
            type="button"
            onMouseDown={(event) => {
              event.preventDefault();
              setDraftCookUserByDay((prev) => ({ ...prev, [dayKey]: null }));
              setAssigneeOpen((prev) => ({ ...prev, [dayKey]: false }));
            }}
          >
            Yo ({user?.displayName || "mi usuario"})
          </button>
          {users.map((person) => {
            return (
              <button
              className="kitchen-suggestion is-assignee"
              key={person.id}
              type="button"
              onMouseDown={(event) => {
                event.preventDefault();
                setDraftCookUserByDay((prev) => ({ ...prev, [dayKey]: String(person.id) }));
                setAssigneeOpen((prev) => ({ ...prev, [dayKey]: false }));
              }}
            >
                <span className="kitchen-assignee-name">{person.displayName}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  const startEditingDay = async (day, options = {}) => {
    const dayKey = day.date.slice(0, 10);
    const currentEditingDayKey = editingDayKeyRef.current;
    if (currentEditingDayKey && currentEditingDayKey !== dayKey) {
      const saved = await persistFinalCookAssignment(currentEditingDayKey, "day-change");
      if (!saved) return false;
    }
    const dishName = day.mainDishId ? dishMap.get(day.mainDishId)?.name : "";
    const initialCookUserId = normalizeCookUserId(
      Object.prototype.hasOwnProperty.call(options, "initialCookUserId")
        ? options.initialCookUserId
        : day?.cookUserId
    );
    setSelectedDay(dayKey);
    setEditingDays({ [dayKey]: true });
    setDraftCookUserByDay((prev) => ({ ...prev, [dayKey]: initialCookUserId }));
    setPersistedCookUserByDay((prev) => ({ ...prev, [dayKey]: normalizeCookUserId(day?.cookUserId) }));
    setAddIngredientsOpen((prev) => ({ ...prev, [dayKey]: Boolean(day.ingredientOverrides?.length) }));
    setMainDishQueries((prev) => ({ ...prev, [dayKey]: dishName || "" }));
    setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
    return true;
  };

  const stopEditingDay = async (dayKey, reason = "explicit-save") => {
    const saved = await persistFinalCookAssignment(dayKey, reason);
    if (!saved) return false;
    setEditingDays({});
    setAssigningDayKey((current) => (current === dayKey ? "" : current));
    setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
    setAddIngredientsOpen((prev) => ({ ...prev, [dayKey]: false }));
    return true;
  };

  const focusMainDish = (dayKey) => {
    window.requestAnimationFrame(() => {
      const node = mainDishRefs.current.get(dayKey);
      if (node) {
        node.focus();
      }
    });
  };

  const openDayEditor = useCallback(
    (targetDate, plateId) => {
      if (!targetDate || !visibleDays.length) return false;
      const targetDay = visibleDays.find((day) => day.date?.slice(0, 10) === targetDate);
      if (!targetDay) return false;

      const targetIndex = visibleDays.findIndex((day) => day.date?.slice(0, 10) === targetDate);
      setSelectedDay(targetDate);
      if (targetIndex >= 0) {
        setActiveIndex(targetIndex);
      }

      if (plateId) {
        const targetDish = dishes.find((dish) => dish._id === plateId);
        if (targetDish) {
          setMainDishQueries((prev) => ({ ...prev, [targetDate]: targetDish.name }));
          void applyMainDishSelection(targetDay, targetDish._id, targetDish.name, {
            closeOnSuccess: true,
            assignSelfIfUnassigned: true
          });
        }
      } else {
        startEditingDay(targetDay);
        focusMainDish(targetDate);
      }

      window.requestAnimationFrame(() => {
        const dayNode =
          dayRefs.current.get(targetDate) || document.getElementById(`daycard-${targetDate}`);
        scrollCarouselToDay(targetDate, "smooth");
        dayNode?.focus?.({ preventScroll: true });
      });

      return true;
    },
    [
      applyMainDishSelection,
      dishes,
      focusMainDish,
      scrollCarouselToDay,
      startEditingDay,
      visibleDays
    ]
  );

  useEffect(() => {
    const assignPlateId = searchParams.get("assignPlateId") || searchParams.get("plateId");
    const assignDate = searchParams.get("date");
    const assignMealType = normalizeMealType(searchParams.get("mealType") || "lunch");
    if (!assignPlateId || !mondayOf(assignDate)) return;

    const intentKey = `${assignPlateId}-${assignDate}-${assignMealType}`;
    if (assignIntentRef.current?.key === intentKey) {
      return;
    }

    assignIntentRef.current = {
      key: intentKey,
      handled: false,
      plateId: assignPlateId,
      date: assignDate,
      mealType: assignMealType
    };
    setMealTab(assignMealType);

    const targetWeekStart = mondayOf(assignDate);
    if (weekStart !== targetWeekStart) {
      setWeekStart(targetWeekStart);
    }
  }, [searchParams, weekStart]);

  const clearAssignParams = useCallback(() => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("assignPlateId");
    nextParams.delete("plateId");
    nextParams.delete("assign");
    nextParams.delete("week");
    nextParams.delete("date");
    nextParams.delete("mealType");
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const intent = assignIntentRef.current;
    if (!intent || intent.handled) return;
    if (loading || !plan || !visibleDays.length) return;

    const planWeekStart = plan?.weekStart
      ? mondayOf(plan.weekStart.slice(0, 10))
      : null;
    if (planWeekStart && planWeekStart !== weekStart) return;

    const { date: assignDate, plateId: assignPlateId, key: intentKey, mealType: assignMealType } = intent;
    if (normalizeMealType(assignMealType) !== selectedMealType) return;
    const targetDay = visibleDays.find((day) => day.date?.slice(0, 10) === assignDate);
    if (!targetDay) {
      setWeekNotice({ type: "error", message: "El día elegido no está activo en esta semana. Añádelo a la planificación antes de asignar el plato." });
      assignIntentRef.current = { key: intentKey, handled: true };
      clearAssignParams();
      return;
    }
    openDayEditor(assignDate, assignPlateId);

    assignIntentRef.current = { key: intentKey, handled: true };
    clearAssignParams();
  }, [
    clearAssignParams,
    loading,
    openDayEditor,
    plan,
    selectedMealType,
    visibleDays,
    weekStart
  ]);

  useEffect(() => {
    const hasAssignIntent = Boolean(searchParams.get("assignPlateId") || searchParams.get("plateId"));
    if (hasAssignIntent) return;

    const targetDate = String(searchParams.get("date") || "").trim();
    if (!targetDate) return;

    const parsedTargetDate = parseISODateInput(targetDate);
    if (!parsedTargetDate || !mondayOf(targetDate)) return;

    const targetMealType = normalizeMealType(searchParams.get("mealType") || "lunch");
    if (targetMealType !== mealTab) {
      setMealTab(targetMealType);
    }

    const targetWeekStart = getMondayISO(parsedTargetDate);
    if (weekStart !== targetWeekStart) {
      setWeekStart(targetWeekStart);
      return;
    }

    const targetDayExists = visibleDays.some((day) => day?.date?.slice(0, 10) === targetDate);
    if (!targetDayExists) return;

    if (selectedDayRef.current !== targetDate) {
      setSelectedDay(targetDate);
    }

    requestAnimationFrame(() => {
      const target = dayRefs.current.get(targetDate) || document.getElementById(`daycard-${targetDate}`);
      target?.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "start" });
      target?.focus?.({ preventScroll: true });
    });

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("week");
    nextParams.delete("date");
    nextParams.delete("mealType");
    setSearchParams(nextParams, { replace: true });
  }, [mealTab, searchParams, setSearchParams, setWeekStart, visibleDays, weekStart]);

  const handleAssignCta = async (day, canEdit, isAssigned) => {
    const dayKey = day.date.slice(0, 10);
    if (!canEdit && (isAssigned || !user)) return;
    setSelectedDay(dayKey);
    setEditingDays({});
    setAssigningDayKey(dayKey);
    setMainDishQueries((prev) => ({ ...prev, [dayKey]: day.mainDishId ? dishMap.get(day.mainDishId)?.name || "" : "" }));
    setMainDishOpen((prev) => ({ ...prev, [dayKey]: true }));
    focusMainDish(dayKey);
  };

  const handleRandomAssignCta = async (day, canEdit, isAssigned, options = {}) => {
    const { mode = "all", packId = null, unrestricted = false } = options;
    const dayKey = day.date.slice(0, 10);
    setDayErrors((prev) => ({ ...prev, [dayKey]: "" }));

    if (!dishesReadyForCurrentHousehold) {
      setDayErrors((prev) => ({
        ...prev,
        [dayKey]: "Estamos actualizando los platos del hogar. Intenta de nuevo en un momento."
      }));
      return;
    }

    const clickWeekStart = weekStartRef.current;
    if (!canEdit && (isAssigned || !userRef.current)) {
      return;
    }

    const fetchRandomCandidate = async () => {
      const mealType = dayMealType(day);
      const randBody = { mealType, ...(unrestricted ? { unrestricted: true } : {}) };
      if (mode === "mine") randBody.myDishesOnly = true;
      if (mode === "catalog" && packId) randBody.packId = packId;
      return apiSync(`/api/kitchen/weeks/${clickWeekStart}/day/${dayKey}/random-main`, {
        method: "POST",
        body: JSON.stringify(randBody)
      });
    };

    let randomResponse;
    try {
      randomResponse = await fetchRandomCandidate();
    } catch (err) {
      setDayErrors((prev) => ({
        ...prev,
        [dayKey]: err.message || "No se pudo seleccionar un plato aleatorio."
      }));
      return;
    }

    if (clickWeekStart !== weekStartRef.current) return;
    if (!randomResponse?.dish) {
      const reason = String(randomResponse?.reason || "");
      const message = reason === "all_used"
        ? "Esta semana ya se han usado todos los platos disponibles."
        : reason === "only_special"
          ? "No hay platos disponibles para elegir al azar (los platos especiales están excluidos)."
          : "No hay platos disponibles en este hogar para elegir al azar.";
      setDayErrors((prev) => ({
        ...prev,
        [dayKey]: message
      }));
      return;
    }

    let randomDish = randomResponse.dish;

    const firstUpdatePayload = buildMainDishUpdatePayload(day, randomDish._id);
    if (!day?.cookUserId && userRef.current) {
      firstUpdatePayload.cookUserId = userRef.current?.id || userRef.current?._id || null;
    }
    {
      const shoppingChoice = await chooseInclusion({
        day,
        dayKey,
        dishId: randomDish._id, dishName: randomDish.name, dish: randomDish
      });
      if (!shoppingChoice.proceed) return;
      firstUpdatePayload.includeMainIngredients = shoppingChoice.include ?? false;
    }
    let updateResult = await updateDay(
      day,
      firstUpdatePayload,
      { weekStart: clickWeekStart, returnErrorObject: true, source: "random" }
    );

    const shouldRetry =
      !updateResult?.plan
      && String(updateResult?.error?.message || "")
        .toLowerCase()
        .includes("no pertenece a este hogar");

    if (shouldRetry) {
      try {
        await refreshCurrentDishes();
        randomResponse = await fetchRandomCandidate();
        const retryDish = randomResponse?.dish || null;
        if (!retryDish?._id) {
          return;
        }
        const retryPayload = buildMainDishUpdatePayload(day, retryDish._id);
        if (!day?.cookUserId && userRef.current) {
          retryPayload.cookUserId = userRef.current?.id || userRef.current?._id || null;
        }
        // This is the same assignment; keep the decision already made for this operation.
        retryPayload.includeMainIngredients = firstUpdatePayload.includeMainIngredients;
        updateResult = await updateDay(
          day,
          retryPayload,
          { weekStart: clickWeekStart, returnErrorObject: true, source: "random" }
        );
        randomDish = retryDish;
      } catch (_err) {
        return;
      }
    }

    if (updateResult?.plan) {
      setMainDishQueries((prev) => ({ ...prev, [dayKey]: randomDish.name }));
      closeDayAssignmentState(dayKey);
      triggerAssignmentFeedback(dayKey);
    }
  };

  const openDishModal = (dayKey, name, options = {}) => {
    const { mode = "main", mealType = selectedMealType } = options;
    setDishModalDayKey(dayKey);
    setDishModalName(name);
    setDishModalMode(mode);
    setDishModalMealType(normalizeMealType(mealType));
    setDishModalOpen(true);
  };

  const closeDishModal = () => {
    setDishModalOpen(false);
    setDishModalName("");
    setDishModalDayKey(null);
    setDishModalMode("main");
    setDishModalMealType("lunch");
  };

  const attendeeDialogMembers = useMemo(
    () => [...users].sort((a, b) => String(a?.displayName || "").localeCompare(String(b?.displayName || ""), "es")),
    [users]
  );
  const attendeeDialogSelectedMembers = useMemo(() => {
    if (!attendeeDialogDay) return [];
    const selectedSet = new Set(attendeeDraftIds.map((id) => String(id)));
    return attendeeDialogMembers.filter((member) => selectedSet.has(String(member.id)));
  }, [attendeeDialogDay, attendeeDialogMembers, attendeeDraftIds]);
  const attendeeDraftTotal = attendeeDraftIds.length + attendeeDraftExtraGuests;

  const handleDishSaved = async (dish) => {
    if (!dish) return;
    setDishes((prev) => {
      const exists = prev.some((item) => item._id === dish._id);
      if (exists) {
        return prev.map((item) => (item._id === dish._id ? dish : item));
      }
      return [dish, ...prev];
    });
    if (dishModalDayKey) {
      const targetDay = visibleDays.find((day) => day.date?.slice(0, 10) === dishModalDayKey);
      if (targetDay) {
        await applyMainDishSelection(targetDay, dish._id, dish.name, {
          closeOnSuccess: true,
          dish, assignSelfIfUnassigned: assigningDayKey === dishModalDayKey
        });
        setMainDishQueries((prev) => ({ ...prev, [dishModalDayKey]: dish.name }));
        setMainDishOpen((prev) => ({ ...prev, [dishModalDayKey]: false }));
      }
    }
  };

  const createLock = useRef(false);
  const handleCreatePlan = async (suggest = false) => {
    if (createLock.current) return;
    createLock.current = true;
    setCreatingPlan(true);
    setLoadError("");
    try {
      const data = await apiSync(`/api/kitchen/weeks/${weekStart}`, {
        method: "POST"
      });
      if (weekStartRef.current !== weekStart) return;
      setPlan(data.plan || null);
      if (suggest && data.plan) await handleConfirmWeekRandomize("all", null, data.plan.days || []);
    } catch (err) {
      if (weekStartRef.current !== weekStart) return;
      setWeekNotice({ type: "error", message: err.message || "No se pudo crear la planificación semanal." });
    } finally {
      createLock.current = false;
      setCreatingPlan(false);
    }
  };

  const handleCategoryCreated = useCallback(async (name, color) => {
    const payload = { name };
    if (color?.colorBg) {
      payload.colorBg = color.colorBg;
      payload.colorText = color.colorText;
    }
    const data = await apiSync("/api/categories", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    const category = data.category;
    setCategories((prev) => {
      if (prev.some((item) => item._id === category._id)) {
        return prev;
      }
      return [...prev, category];
    });
    return category;
  }, []);

  const selectWeek = (value, last = false, fromGesture = false, calendarJump = false) => {
    const next = normalizeWeekStart(value);
    if (weekStart === next && !calendarJump) return;
    const narrow = window.matchMedia("(max-width: 767px)").matches;
    pendingJumpToCurrentRef.current = !calendarJump && !narrow && next === getMondayISO();
    if (narrow) {
      cancelDayTapMotion();
      const cached = queryClient.getQueryData(planningQuery(next, user).queryKey);
      const nextPlan = cached?.plan || null;
      const nextDays = (nextPlan?.days || []).filter(day => dayMealType(day) === selectedMealType);
      const target = nextDays.length
        ? (last === true ? nextDays.at(-1) : nextDays[0]).date.slice(0, 10)
        : addDaysToISO(next, last === true ? (weekendsEnabledByDefault ? 6 : 4) : 0);
      // Discard the in-flight response from the previous selection immediately.
      pendingMobileDayTap.current = null;
      if (weekStart !== next) loadRequestSeqRef.current += 1;
      weekStartRef.current = next;
      mobileUrlWeek.current = next;
      pendingMobileWeekDay.current = { week: next, last: last === true };
      mobileWeekArrival.current = cached === undefined ? { week: next, last: last === true, initialDay: target } : null;
      selectedDayRef.current = target;
      setSelectedDay(target);
      setActiveIndex(last === true ? Math.max(0, nextDays.length ? nextDays.length - 1 : weekendsEnabledByDefault ? 6 : 4) : 0);
      setPlan(nextPlan);
      setLoadError("");
      setIsNavLoading(cached === undefined);
      if (fromGesture) {
        setContentSlideClass("");
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          setWeekMotion({ week: next, forward: next > weekStart });
        }
      } else {
        setWeekMotion(null);
        setContentSlideClass(calendarJump ? "" : next > weekStart ? "slide-from-right" : "slide-from-left");
      }
      navigator.vibrate?.(9);
    }
    if (calendarJump && !narrow) {
      if (weekStart !== next) loadRequestSeqRef.current += 1;
      const cached = queryClient.getQueryData(planningQuery(next, user).queryKey);
      if (weekStart !== next) setPlan(cached?.plan || null);
      setSelectedDay(next);
      setActiveIndex(0);
      setContentSlideClass("");
    }
    weekDirRef.current = calendarJump ? null : next > weekStart ? "next" : "prev";
    const params = new URLSearchParams(searchParams);
    params.set("week", next);
    for (const key of ["date", "assignPlateId", "plateId", "assign", "mealType"]) params.delete(key);
    assignIntentRef.current = null;
    setSearchParams(params, { replace: true });
    setWeekStart(next);
  };

  useEffect(() => {
    const element = carouselRef.current;
    if (!narrowHeader || loading || !element || !dayKeys.length) return;
    let returnAnimation = null;
    const resetElastic = (spring = false) => {
      const transform = element.style.transform;
      if (!transform) return;
      element.style.removeProperty("transform");
      returnAnimation?.cancel();
      if (spring && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        returnAnimation = element.animate([
          { transform },
          { transform: "translateX(0)" }
        ], { duration: 220, easing: "cubic-bezier(.2,1.25,.4,1)" });
      }
    };
    const startGesture = event => {
      if (event.touches.length !== 1) return;
      cancelDayTapMotion();
      returnAnimation?.cancel();
      resetElastic();
      const touch = event.touches[0];
      const selected = selectedDayRef.current;
      const width = element.querySelector(".kitchen-day-card.is-selected")?.offsetWidth || element.clientWidth;
      const edgeTolerance = Math.max(2, width * .02);
      const distanceFromEnd = Math.max(0, element.scrollWidth - element.clientWidth - element.scrollLeft);
      edgeGesture.current = {
        x: touch.clientX, y: touch.clientY,
        width, step: 0,
        samples: [{ x: touch.clientX, time: event.timeStamp }],
        first: selected === dayKeys[0] || element.scrollLeft <= edgeTolerance,
        last: selected === dayKeys.at(-1) || distanceFromEnd <= edgeTolerance
      };
    };
    const direction = (start, touch) => {
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < Math.abs(dy) * 1.25) return 0;
      if (dx > 0 && start.first) return -1;
      if (dx < 0 && start.last) return 1;
      return 0;
    };
    const resetOutgoing = () => {
      for (const header of getWeekMotionElements()) {
        header.style.removeProperty("transform");
        header.style.removeProperty("opacity");
      }
    };
    const moveGesture = event => {
      const start = edgeGesture.current;
      const touch = event.touches[0];
      if (!start || !touch || event.touches.length !== 1) return;
      const dx = touch.clientX - start.x;
      if (!start.step && Math.abs(dx) < 2) return;
      // Only capture outward horizontal gestures at the actual week edges.
      // Safari otherwise takes ownership of native scrolling and cancels touchend.
      const step = start.step || direction(start, touch);
      if (step && event.cancelable) event.preventDefault();
      if (!step) {
        resetOutgoing();
        return;
      }
      start.step = step;
      start.samples.push({ x: touch.clientX, time: event.timeStamp });
      start.samples = start.samples.filter(sample => event.timeStamp - sample.time <= 120);
      const distance = Math.max(0, -step * dx);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const maxPull = start.width * .18;
      const pull = maxPull * (1 - Math.exp(-distance / maxPull));
      element.style.transform = `translateX(${-step * pull}px)`;
      weekVisualAnimations.current.forEach(animation => animation.cancel());
      weekVisualAnimations.current = [];
      const progress = Math.min(1, distance / 90);
      for (const header of getWeekMotionElements()) {
        header.style.transform = `translateX(${-step * 20 * progress}px)`;
        header.style.opacity = String(1 - .75 * progress);
      }
    };
    const finishGesture = event => {
      const start = edgeGesture.current;
      edgeGesture.current = null;
      resetOutgoing();
      const touch = event.changedTouches[0];
      if (!start || !touch) { resetElastic(true); return; }
      const step = start.step || direction(start, touch);
      const distance = step ? -step * (touch.clientX - start.x) : 0;
      const recentSamples = start.samples.filter(sample => event.timeStamp - sample.time <= 120);
      const recentStart = recentSamples[0];
      const elapsed = recentStart ? event.timeStamp - recentStart.time : 0;
      const velocity = elapsed > 0 ? -step * (touch.clientX - recentStart.x) / elapsed : 0;
      const flick = distance >= Math.max(12, start.width * .035) && velocity >= .55;
      if (step && (distance >= start.width * .15 || flick)) {
        resetElastic();
        selectWeek(addDaysToISO(weekStart, step * 7), step < 0, true);
      } else {
        resetElastic(true);
      }
    };
    const cancelGesture = () => { edgeGesture.current = null; resetOutgoing(); resetElastic(true); };
    element.addEventListener("touchstart", startGesture, { passive: true });
    element.addEventListener("touchmove", moveGesture, { passive: false });
    element.addEventListener("touchend", finishGesture, { passive: true });
    element.addEventListener("touchcancel", cancelGesture, { passive: true });
    return () => {
      element.removeEventListener("touchstart", startGesture);
      element.removeEventListener("touchmove", moveGesture);
      element.removeEventListener("touchend", finishGesture);
      element.removeEventListener("touchcancel", cancelGesture);
      resetOutgoing();
      resetElastic();
      returnAnimation?.cancel();
    };
  }, [narrowHeader, loading, dayKeys, weekStart, selectedMealType, weekendsEnabledByDefault, user, searchParams, setSearchParams, setWeekStart]);

  const handleOpenCurrentShoppingList = useCallback(() => {
    navigate("/kitchen/compra");
  }, [navigate]);

  const focusWeekendDay = useCallback((targetDate, nextVisibleDays) => {
    if (!targetDate) return;
    const targetIndex = nextVisibleDays.findIndex((day) => day?.date?.slice(0, 10) === targetDate);
    setSelectedDay(targetDate);
    if (targetIndex >= 0) {
      setActiveIndex(targetIndex);
    }
    window.requestAnimationFrame(() => {
      const dayElement = dayRefs.current.get(targetDate) || document.getElementById(`daycard-${targetDate}`);
      if (targetIndex >= 0) {
        scrollCarouselToDay(targetDate, "smooth");
      }
      dayElement?.focus?.({ preventScroll: true });
    });
  }, [scrollCarouselToDay]);

  const handleAddWeekendDays = useCallback(async (requestedDays) => {
    const normalizedDays = Array.isArray(requestedDays)
      ? requestedDays.filter((value) => value === "saturday" || value === "sunday")
      : [];
    if (!normalizedDays.length || weekendBusy || weekDeleteBusy || weekRandomizing || weekMutationLock.current || weekScopeRef.current !== weekScope) return;
    weekMutationLock.current = true;
    setWeekendBusy(true);
    setLoadError("");
    try {
      const data = await apiSync(`/api/kitchen/weeks/${weekStart}/weekend`, {
        method: "POST",
        body: JSON.stringify({
          mealType: selectedMealType,
          days: normalizedDays,
          ...(narrowHeader ? { scope: "week" } : {})
        })
      });
      const nextPlan = data?.plan || null;
      if (weekScopeRef.current !== weekScope) return;
      setPlan(nextPlan);
      const nextVisibleDays = Array.isArray(nextPlan?.days)
        ? nextPlan.days.filter((day) => dayMealType(day) === selectedMealType)
        : [];
      const createdDates = Array.isArray(data?.createdDates) ? data.createdDates : [];
      const fallbackDate = normalizedDays
        .map((dayName) => addDaysToISO(weekStart, OPTIONAL_WEEKEND_DAY_OFFSETS[dayName]))
        .find(Boolean);
      const targetDate = createdDates[0] || fallbackDate || "";
      focusWeekendDay(targetDate, nextVisibleDays);
    } catch (err) {
      if (weekScopeRef.current === weekScope) setLoadError(err.message || "No se pudo añadir el fin de semana.");
    } finally {
      weekMutationLock.current = false;
      setWeekendBusy(false);
    }
  }, [focusWeekendDay, selectedMealType, weekStart, weekendBusy, weekDeleteBusy, weekRandomizing, weekScope, narrowHeader]);

  const handleRemoveWeekend = async () => {
    if (!isOwnerAdmin || weekendBusy || weekMutationLock.current) return;
    weekMutationLock.current = true;
    setWeekendBusy(true);
    try {
      const data = await apiSync(`/api/kitchen/weeks/${weekStart}/weekend`, { method: "DELETE" });
      if (weekScopeRef.current !== weekScope) return;
      setPlan(data.plan);
      setWeekendPanelOpen(false);
      const remaining = (data.plan?.days || []).filter(day => dayMealType(day) === selectedMealType);
      if (!remaining.some(day => day.date.slice(0, 10) === selectedDayRef.current)) {
        focusWeekendDay(remaining.at(-1)?.date?.slice(0, 10), remaining);
      }
    } catch (error) {
      setWeekNotice({ type: "error", message: error.message || "No se pudo quitar el fin de semana." });
      setWeekendPanelOpen(false);
    } finally {
      weekMutationLock.current = false;
      setWeekendBusy(false);
    }
  };

  if (loading) {
    return (
      <KitchenLayout containerClassName={`kitchen-week-canvas ${selectedMealType === "dinner" ? "kitchen-dinner-canvas" : ""}`}>
        <WeekPageSkeleton showTabs />
      </KitchenLayout>
    );
  }

  const handleSelectDay = async (dayKey, keepTabFocus = false) => {
    const currentEditingDayKey = editingDayKeyRef.current;
    if (currentEditingDayKey && currentEditingDayKey !== dayKey) {
      const saved = await stopEditingDay(currentEditingDayKey, "day-change");
      if (!saved) return;
    }
    if (assigningDayKey && assigningDayKey !== dayKey) {
      closeDayAssignmentState(assigningDayKey);
    }
    const targetIndex = dayKeys.indexOf(dayKey);
    if (narrowHeader && targetIndex >= 0) {
      const currentCard = dayRefs.current.get(selectedDay);
      const carousel = carouselRef.current;
      const currentTab = weekControlsRef.current?.querySelector(".kitchen-weekday-tab.is-active");
      const cardStyle = carousel ? getComputedStyle(carousel) : null;
      const tabStyle = currentTab ? getComputedStyle(currentTab) : null;
      const cardStart = cardStyle ? { transform: cardStyle.transform, opacity: cardStyle.opacity } : null;
      const tabStart = tabStyle ? { transform: tabStyle.transform, opacity: tabStyle.opacity } : null;
      cancelDayTapMotion();
      const previousTap = pendingMobileDayTap.current;
      pendingMobileDayTap.current = null;
      if (mobileWeekAnchor.current === previousTap) mobileWeekAnchor.current = null;
      if (dayKey === selectedDay) {
        selectedDayRef.current = dayKey;
        setSelectedDay(dayKey);
        setActiveIndex(targetIndex);
        scrollCarouselToDay(dayKey, "instant");
        if (!keepTabFocus) dayRefs.current.get(dayKey)?.focus?.({ preventScroll: true });
        return;
      }
      const commitTap = motion => {
        if (weekStartRef.current !== weekStart || (motion && dayTapMotionRef.current !== motion)) return;
        const tap = { week: weekStart, key: dayKey, motion };
        pendingMobileDayTap.current = tap;
        mobileWeekAnchor.current = tap;
        selectedDayRef.current = dayKey;
        setSelectedDay(dayKey);
        setActiveIndex(targetIndex);
        if (!keepTabFocus) dayRefs.current.get(dayKey)?.focus?.({ preventScroll: true });
      };
      if (!currentCard || !carousel || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        commitTap(null);
      } else {
        const direction = targetIndex > dayKeys.indexOf(selectedDay) ? 1 : -1;
        const motion = { direction, animations: [], timer: null };
        dayTapMotionRef.current = motion;
        motion.animations.push(carousel.animate([
          cardStart,
          { transform: `translateX(${-direction * 36}px) scale(.98)`, opacity: .55 }
        ], { duration: 100, easing: "ease-in", fill: "forwards" }));
        if (currentTab) motion.animations.push(currentTab.animate([
          tabStart,
          { transform: `translateX(${-direction * 5}px)`, opacity: .75 }
        ], { duration: 100, easing: "ease-in", fill: "forwards" }));
        motion.timer = setTimeout(() => commitTap(motion), 100);
      }
      return;
    }
    if (narrowHeader) cancelDayTapMotion();
    setSelectedDay(dayKey);
    if (targetIndex >= 0) {
      setActiveIndex(targetIndex);
    }
    const target = dayRefs.current.get(dayKey) || document.getElementById(`daycard-${dayKey}`);
    scrollCarouselToDay(dayKey, "smooth");
    if (!keepTabFocus) target?.focus?.({ preventScroll: true });
  };

  const handleCreateDishFromStrip = (dayKey) => {
    openDayEditor(dayKey);
  };

  const handleCarouselScroll = (direction) => {
    if (!dayKeys.length) return;
    const nextIndex = Math.min(dayKeys.length - 1, Math.max(0, activeIndex + direction));
    const nextDay = dayKeys[nextIndex];
    if (!nextDay) return;
    setSelectedDay(nextDay);
    setActiveIndex(nextIndex);
    scrollCarouselToDay(nextDay, "smooth");
  };

  const runRandomizeOption = (mode, packId = null) => {
    closeRandomizeMenu();
    if (randomizeDayContext) {
      handleRandomAssignCta(randomizeDayContext.day, randomizeDayContext.canEdit, randomizeDayContext.isAssigned, { mode, packId });
      return;
    }
    handleConfirmWeekRandomize(mode, packId);
  };

  const renderRandomizePanel = (inline = false) => (
    <div
      className={["kitchen-randomize-menu", inline ? "kitchen-randomize-accordion" : ""].filter(Boolean).join(" ")}
      role={inline ? "region" : "dialog"}
      aria-modal={inline ? undefined : "true"}
      id={inline ? "week-randomize-accordion" : undefined}
      aria-label={randomizeDayContext ? "Opciones de randomizacion del dia" : "Opciones de randomizacion de semana"}
      onClick={(e) => e.stopPropagation()}
    >
      {randomizeCatalogPanelOpen ? (
        <div className="kitchen-randomize-catalog-panel">
          <div className="kitchen-randomize-catalog-header">
            <button
              type="button"
              className="kitchen-randomize-back"
              onClick={() => {
                setRandomizeCatalogPanelOpen(false);
                setSelectedCatalogPackId("");
              }}
            >
              <ChevronIcon width="16" height="16" />
              Volver
            </button>
            <span>Elige una colección</span>
          </div>
          <div className="kitchen-catalog-picker-list">
            {installedPacksStatus === "loading" ? (
              <p className="kitchen-muted kitchen-randomize-state">Cargando colecciones...</p>
            ) : installedPacksStatus === "error" ? (
              <div className="kitchen-randomize-state">
                <p className="kitchen-muted">No se pudieron cargar tus colecciones</p>
                <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={loadInstalledPacks}>
                  Reintentar
                </ActionButton>
              </div>
            ) : installedPacks.length === 0 ? (
              <div className="kitchen-randomize-state">
                <p className="kitchen-muted">Todavía no tienes colecciones instaladas.</p>
                <ActionButton keepLayout variant="secondary"
                  type="button"
                  className="kitchen-button secondary"
                  onClick={() => window.open("/kitchen/catalogo", "_blank", "noopener,noreferrer")}
                >
                  Ver catálogo
                </ActionButton>
              </div>
            ) : (
              installedPacks.map((pack) => {
                const packId = String(pack.id || pack._id || pack.packId || "");
                const isSelected = selectedCatalogPackId === packId;
                return (
                  <button
                    key={packId}
                    type="button"
                    className={`kitchen-catalog-picker-item ${isSelected ? "is-selected" : ""}`}
                    onClick={() => setSelectedCatalogPackId(packId)}
                    aria-pressed={isSelected}
                  >
                    <span className="kitchen-catalog-picker-name">{pack.name || pack.title}</span>
                    {pack.subtitle || pack.dietLabel ? (
                      <span className="kitchen-catalog-picker-meta">{pack.subtitle || pack.dietLabel}</span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
          <ActionButton keepLayout variant="primary"
            type="button"
            className="kitchen-button kitchen-randomize-catalog-cta"
            disabled={!selectedCatalogPackId || weekRandomizing}
            onClick={() => runRandomizeOption("catalog", selectedCatalogPackId)}
          >
            Elegir de esta colección
          </ActionButton>
        </div>
      ) : (
        <>
          {!inline ? (
            <div className="kitchen-randomize-menu-header">
              <span className="kitchen-randomize-menu-title">
                {randomizeDayContext ? "Sugerir plato" : "Proponer menú semanal"}
              </span>
              <button
                type="button"
                className="kitchen-randomize-menu-close"
                onClick={closeRandomizeMenu}
                aria-label="Cerrar"
              >
                <CloseIcon width="16" height="16" />
              </button>
            </div>
          ) : null}
          {!randomizeDayContext && canUseDinners && dinnersEnabled && plan?.days?.some(d => d.mealType === "dinner") &&
            <button type="button" className="kitchen-randomize-menu-option" disabled={weekRandomizing} onClick={() => runRandomizeOption("both")}>
              <Shuffle width="18" height="18" /><span><strong>Comidas y cenas</strong><small>Completa solo los huecos desde hoy</small></span>
            </button>}
          <button
            type="button"
            className="kitchen-randomize-menu-option"
            disabled={weekRandomizing}
            onClick={() => runRandomizeOption("all")}
          >
            <Shuffle width="18" height="18" />
            <span>
              <strong>Usar todos los platos</strong>
              <small>Incluye los platos disponibles para sugerencias</small>
            </span>
          </button>
          <button
            type="button"
            className="kitchen-randomize-menu-option"
            disabled={weekRandomizing}
            onClick={openCatalogRandomizePanel}
          >
            <BookOpen width="18" height="18" />
            <span>
              <strong>Del catálogo</strong>
              <small>Elige una de tus colecciones</small>
            </span>
            <ChevronRight className="kitchen-randomize-menu-chevron" width="16" height="16" />
          </button>
          <button
            type="button"
            className="kitchen-randomize-menu-option"
            disabled={weekRandomizing}
            onClick={() => runRandomizeOption("mine")}
          >
            <UserLucide width="18" height="18" />
            <span>
              <strong>Solo mis platos</strong>
              <small>Platos creados en tu hogar</small>
            </span>
          </button>
        </>
      )}
    </div>
  );

  if (isDiodGlobalMode) {
    return (
      <KitchenLayout>
        <div className="kitchen-card">
          <h3>Selecciona un hogar para ver la semana</h3>
          <p className="kitchen-muted">En modo global DIOD no mostramos planificación semanal ni asignaciones de hogar.</p>
        </div>
      </KitchenLayout>
    );
  }

  return (
    <KitchenLayout containerClassName={`kitchen-week-canvas ${selectedMealType === "dinner" ? "kitchen-dinner-canvas" : ""}`}>
      <div ref={weekControlsRef} className={["kitchen-week-controls", contentSlideClass, isNavLoading && !narrowHeader ? "is-nav-loading" : ""].filter(Boolean).join(" ")}>
        <div className="kitchen-week-mobile-frame" data-tour-id="planning-week">
          {shoppingIssue === weekStart && <div role="alert" className="kitchen-alert error">
            El menú está guardado. La lista necesita actualizarse.
            <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={async event => {
              const button = event.currentTarget;
              button.disabled = true;
              try {
                await apiSync(`/api/kitchen/shopping/${weekStart}/rebuild`, { method: "POST" });
                if (weekStartRef.current === weekStart) setShoppingIssue(null);
              } catch (error) { setWeekNotice({ type: "error", message: error.message }); }
              finally { button.disabled = false; }
            }}>Actualizar lista</ActionButton>
          </div>}
          {undoDay && <div className="lf-undo" role="status" key={undoDish.updatedAt}>
            <span>{undoDish.message || "Plato cambiado"}</span>
            <button type="button" onClick={async () => {
              setUndoDish(null);
              const restored = await updateDay(undoDay, undoDish.fields, { undo: true });
              if (restored) setMainDishQueries(prev => ({ ...prev, [undoDish.dayKey]: dishMap.get(undoDish.fields.mainDishId)?.name || "" }));
            }}>Deshacer</button>
          </div>}
          {isNavLoading ? <div className="kitchen-week-nav-progress" aria-hidden="true" /> : null}
          <FixedMobileHeader planning>
          <section className="kitchen-week-header" data-tour-id="week-controls">
            <PageHeader
              className="kitchen-week-page-header"
              title="Planificación"
              primaryAction={
                <div className="planning-title-actions">
                  {canUseDinners ? <div ref={mealGlide} className="phdr-seg-group lf-glide" role="group" aria-label="Tipo de comida">
                    <button
                      type="button"
                      className={`phdr-seg${selectedMealType === "lunch" ? " is-active" : ""}`}
                      aria-pressed={selectedMealType === "lunch"}
                      onClick={() => setMealTab("lunch")}
                    >
                      <Sun size={16} aria-hidden="true" /> Comidas
                    </button>
                    {dinnersEnabled ? (
                      <button
                        type="button"
                        className={`phdr-seg${selectedMealType === "dinner" ? " is-active" : ""}`}
                        aria-pressed={selectedMealType === "dinner"}
                        onClick={() => setMealTab("dinner")}
                      >
                        <Moon size={16} aria-hidden="true" /> Cenas
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="phdr-seg dinner-gate-tab dinner-gate-tab-settings"
                        title="Activa las cenas en Configuración del hogar"
                        aria-expanded={explainDinner} onClick={() => setExplainDinner(v=>!v)}
                      >
                        <Moon size={16} aria-hidden="true" /> Cenas
                      </button>
                    )}
                  </div> : null}
                  <details className="week-more" hidden>
                    <summary aria-label="Más opciones de la semana"><MoreHorizontal size={20} /></summary>
                  </details>
                  <div className="week-tools" style={{ display: "contents" }}>
                    {plan && weekendOptionState.availableDays.length > 0 && (
                      <button type="button" hidden className="weekend-options-menu" onClick={event => {
                        event.currentTarget.parentElement.previousElementSibling?.removeAttribute("open");
                        setWeekendPanelOpen("add");
                      }}>Añadir fin de semana</button>
                    )}
                    {plan && isOwnerAdmin && safeDays.some(day => [5, 6].some(offset => day.date?.slice(0, 10) === addDaysToISO(weekStart, offset))) && (
                      <button type="button" hidden onClick={event => {
                        event.currentTarget.parentElement.previousElementSibling?.removeAttribute("open");
                        setWeekendPanelOpen("remove");
                      }}>Quitar fin de semana</button>
                    )}
                    <ShareWhatsAppButton
                      iconOnly
                      size={20}
                      className="hdr-wa-btn"
                      buttonLabel="Compartir semana por WhatsApp"
                      title="Compartir en Lunchfy"
                      items={[
                        {
                          id: "week",
                          label: "Compartir esta semana",
                          description: "Comparte el menú con alguien de tu hogar. Tendrá que iniciar sesión para verlo.",
                          url: buildWeekShareUrl(weekStart),
                          message: `Este es nuestro menú semanal en Lunchfy: ${buildWeekShareUrl(weekStart)}`
                        }
                      ]}
                    />
                    {isOwnerAdmin && plan && !isNavLoading && !loadError && (
                      <button type="button" className="week-clear" hidden
                        disabled={weekDeleteBusy || weekendBusy || weekRandomizing}
                        onClick={() => { setWeekDeleteStatus(null); setWeekDeleteConfirmOpen(true); }}>
                        <Trash2 size={16} /> Borrar semana
                      </button>
                    )}
                  </div>
                </div>
              }
              secondaryLeft={
                <div className="kitchen-week-header-actions-row">
                  {!canShowWeekRandomize && (
                    <button className="week-suggest-idle" type="button" hidden disabled>
                      <Sparkles size={16} /> Sugerir
                    </button>
                  )}
                  {canShowWeekRandomize ? (
                    canUseFullWeekRandomization ? (
                      <div className="kitchen-week-randomize-wrap" ref={weekRandomizeRef}>
                        <ActionButton keepLayout variant="primary"
                          type="button"
                          className="kitchen-week-randomize-btn"
                          onClick={() => openRandomizeMenu(null)}
                          disabled={weekRandomizing || !dishesReadyForCurrentHousehold}
                          title={!dishesReadyForCurrentHousehold ? "Actualizando platos..." : "Proponer menú semanal"}
                          aria-label={weekRandomizing ? "Preparando el menú" : "Proponer menú semanal"}
                          aria-busy={weekRandomizing}
                          aria-expanded={randomizeMenuOpen && !randomizeDayContext}
                          aria-controls="week-randomize-accordion"
                        >
                          <Sparkles className="week-spark" style={{display:"none"}} size={16} /><DiceIcon /> {weekRandomizing ? <>Preparando…<Delayed ms={400}><progress aria-label="Generando menú"/></Delayed></> : "Sugerir"}
                          <ChevronDownIcon className={`kitchen-week-randomize-chevron ${randomizeMenuOpen && !randomizeDayContext ? "is-open" : ""}`} width="14" height="14" />
                        </ActionButton>
                        <div className={`kitchen-randomize-accordion-shell ${randomizeMenuOpen && !randomizeDayContext ? "is-open" : ""}`}>
                          <div className="kitchen-randomize-accordion-inner">
                            {renderRandomizePanel(true)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <ProGateButton
                        className="kitchen-week-randomize-btn"
                        onClick={subscriptionsEnabled === true ? undefined : () => openRandomizeMenu(null)}
                      >
                        <Sparkles className="week-spark" style={{display:"none"}} size={16} /><DiceIcon /> Sugerir
                      </ProGateButton>
                    )
                  ) : null}
                  {plan && !isNavLoading && !loadError && weekendOptionState.availableDays.length > 0 && (
                    <div className="lf-weekend-header-actions" aria-label="Añadir días a la semana">
                      {!weekendOptionState.hasSaturday && <button type="button" aria-label="Añadir sábado" disabled={weekendBusy || weekDeleteBusy || weekRandomizing} onClick={() => handleAddWeekendDays(["saturday"])}>+ Sábado</button>}
                      {!weekendOptionState.hasSunday && <button type="button" aria-label="Añadir domingo" disabled={weekendBusy || weekDeleteBusy || weekRandomizing} onClick={() => handleAddWeekendDays(["sunday"])}>+ Domingo</button>}
                    </div>
                  )}
                </div>
              }
              secondaryRight={
                <WeekDatePicker
                  weekCaption={isCurrentWeek ? "Semana actual" : weekStart > getMondayISO() ? "Semana siguiente" : "Semana anterior"}
                  planningUser={user}
                  onCalendarSelect={week => selectWeek(week, false, false, true)}
                  selectedWeek={weekStart}
                  onWeekChange={selectWeek}
                  className="kitchen-week-header-navigator"
                />
              }
              footer={<div className="lf-week-mobile-tabs">
              <WeekDayTabs
                weekStart={weekStart}
                today={todayDateKey}
                days={visibleDays}
                selectedDay={selectedDay}
                onSelectDay={handleSelectDay}
                weekendChips={(plan && !loadError && !isNavLoading) || (narrowHeader && visibleDays[0]?.placeholderWeek) ? {
                  hasSaturday: weekendOptionState.hasSaturday,
                  hasSunday: weekendOptionState.hasSunday,
                  onAddSat: () => handleAddWeekendDays(["saturday"]),
                  onAddSun: () => handleAddWeekendDays(["sunday"]),
                  onAddWeekend: () => setWeekendPanelOpen("add"),
                  busy: weekendBusy || weekDeleteBusy || weekRandomizing || isNavLoading || Boolean(loadError),
                } : null}
              />
              </div>}
            />
          </section>
          </FixedMobileHeader>
          <div className="planning-context">
              {proposal?.week === weekStart && proposal.version === plan?.updatedAt && proposal.rows.length > 0 &&
                <details className="lf-explain">
                  <summary>Por qué este menú</summary>
                  {proposal.rows.map(row => <p key={row.date + row.meal}><strong>{row.date.slice(8)} · {row.meal === "dinner" ? "Cena" : "Comida"} · {row.name}</strong> — {row.reasons.join(", ")}</p>)}
                </details>}
              {explainDinner && !dinnersEnabled && <div className="kitchen-alert" role="status">
                Las cenas están desactivadas en este hogar. {isOwnerAdmin
                  ? <ActionButton keepLayout variant="secondary" type="submit" className="kitchen-button secondary" onClick={()=>navigate("/kitchen/configuracion?seccion=miembros")}>Configurar cenas</ActionButton>
                  : "Pide a quien administra el hogar que active «Planificar cenas»."}
              </div>}
              {weekNotice ? (
                <div className={`kitchen-alert ${weekNotice.type}`}>
                  {weekNotice.message}
                </div>
              ) : null}
              {loadError ? <div role="alert" className="kitchen-inline-error">{loadError} <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={() => loadData()}>Reintentar</ActionButton></div> : null}
          </div>

            <FocusLayer>{narrowHeader && weekendPanelOpen && <ModalSheet open
              title={weekendPanelOpen === "remove" ? "Quitar fin de semana" : "Añadir fin de semana"}
              onClose={() => setWeekendPanelOpen(false)}>
              <div className="weekend-sheet-options">
                {weekendPanelOpen === "remove" ? <>
                  <p>Se quitarán sábado y domingo de esta semana, incluidos los platos que hayas planificado.</p>
                  <ActionButton keepLayout variant="primary" type="button" className="kitchen-button" disabled={weekendBusy} onClick={handleRemoveWeekend}>Quitar fin de semana</ActionButton>
                </> : <>
                  {!weekendOptionState.hasSaturday && <ActionButton keepLayout variant="secondary" className="kitchen-button secondary" type="button" onClick={() => { setWeekendPanelOpen(false); handleAddWeekendDays(["saturday"]); }}>Crear sábado</ActionButton>}
                  {!weekendOptionState.hasSunday && <ActionButton keepLayout variant="secondary" className="kitchen-button secondary" type="button" onClick={() => { setWeekendPanelOpen(false); handleAddWeekendDays(["sunday"]); }}>Crear domingo</ActionButton>}
                  {!weekendOptionState.hasSaturday && !weekendOptionState.hasSunday && <ActionButton keepLayout variant="primary" className="kitchen-button" type="button" onClick={() => { setWeekendPanelOpen(false); handleAddWeekendDays(["saturday", "sunday"]); }}>Ambos</ActionButton>}
                </>}
                <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={() => setWeekendPanelOpen(false)}>Cancelar</ActionButton>
              </div>
            </ModalSheet>}</FocusLayer>
          <div className="kitchen-week-carousel" data-swipe-zone="carousel">
            {narrowHeader && weekMotion?.week === weekStart && (
              <span key={`week-notice-${weekMotion.week}`} className="week-crossing-pill" aria-hidden="true">
                {weekMotion.forward ? "Semana siguiente" : "Semana anterior"} · {formatWeekRange(weekStart)}
              </span>
            )}
            {showCarouselControls ? (
              <button
                className="kitchen-week-carousel-arrow is-left"
                type="button"
                onClick={() => handleCarouselScroll(-1)}
                aria-label="Mostrar día anterior"
              >
                <ChevronIcon className="kitchen-week-carousel-arrow-icon" />
              </button>
            ) : null}
            <div
              key={narrowHeader ? weekStart : undefined}
              inert={!narrowHeader && isNavLoading ? "" : undefined}
              aria-busy={isNavLoading}
              className={["kitchen-grid kitchen-week-days", contentSlideClass, isNavLoading && !narrowHeader ? "is-nav-loading" : ""].filter(Boolean).join(" ")}
              id="week-grid"
              ref={carouselRef}
              onAnimationEnd={() => setContentSlideClass("")}
              data-swipe-zone="carousel"
              data-horizontal-scroll="true"
            >
              {!narrowHeader && !plan && !loadError && !isNavLoading ? (
                <section className="kitchen-card kitchen-empty week-start">
                  <h3>¿Qué cocinamos esta semana?</h3>
                  <p>Empieza el {formatDateLabel(weekStart)}. Puedes ajustar cada día después.</p>
                  <div className="kitchen-actions">
                    {canUseFullWeekRandomization && dishes.length > 0 && !assignIntentRef.current?.plateId && (
                      <ActionButton keepLayout variant="primary" type="button" className="kitchen-button" onClick={() => handleCreatePlan(true)} disabled={creatingPlan}>
                        Proponer menú
                      </ActionButton>
                    )}
                    <ActionButton keepLayout variant="secondary" type="button" className={canUseFullWeekRandomization && dishes.length && !assignIntentRef.current?.plateId ? "kitchen-button secondary" : "kitchen-button"}
                      onClick={() => handleCreatePlan()} disabled={creatingPlan}>
                      {creatingPlan ? "Preparando…" : assignIntentRef.current?.plateId ? "Crear semana y añadir el plato" : "Elegir los platos"}
                    </ActionButton>
                  </div>
                </section>
              ) : null}
              {visibleDays.map((day, index) => {
                if (!day?.date) {
                  return (
                    <div key={`day-${index}`} className="kitchen-card kitchen-day-card">
                      <div className="kitchen-day-header">
                        <h3 className="kitchen-day-title">Día sin fecha</h3>
                        <p className="kitchen-muted">Falta la fecha de este día en la planificación.</p>
                      </div>
                    </div>
                  );
                }
                const dayKey = day.date.slice(0, 10);
                if (day.placeholderWeek) {
                  return <section key={dayKey} id={`daycard-${dayKey}`}
                    ref={node => { if (node) dayRefs.current.set(dayKey, node); else dayRefs.current.delete(dayKey); }}
                    className={`kitchen-card kitchen-day-card dc2 is-empty${selectedDay === dayKey ? " is-selected" : ""}${selectedMealType === "dinner" ? " is-dinner-mode" : ""}`}>
                    <div className="dc2-header"><h3 className="dc2-day-name">{formatDateLabel(day.date)}</h3></div>
                    <div className="dc2-empty">
                      <p className="dc2-empty-message">{isNavLoading ? "Cargando semana…" : "Aún no hay plato"}</p>
                      {!isNavLoading && !plan && !loadError && <>
                        <ActionButton keepLayout variant="primary" className="kitchen-button" type="button" disabled={creatingPlan} onClick={() => handleCreatePlan()}>
                          {creatingPlan ? "Preparando…" : "Elegir los platos"}
                        </ActionButton>
                        {canUseFullWeekRandomization && dishes.length > 0 &&
                          <ActionButton keepLayout variant="secondary" className="kitchen-button secondary" type="button" disabled={creatingPlan} onClick={() => handleCreatePlan(true)}>Proponer menú</ActionButton>}
                      </>}
                    </div>
                  </section>;
                }
                const formattedDayLabel = formatDateLabel(day.date);
                const [dayTitlePrimary, dayTitleSecondary] = formattedDayLabel.split(", ");
                const locked = pastLocked(dayKey);
                const canManageAttendees = isOwnerAdmin && !locked;
                const isEditing = !locked && Boolean(editingDays[dayKey]);
                const isAssigning = assigningDayKey === dayKey;
                const draftCookUserId = isEditing && Object.prototype.hasOwnProperty.call(draftCookUserByDay, dayKey)
                  ? normalizeCookUserId(draftCookUserByDay[dayKey])
                  : normalizeCookUserId(day.cookUserId);
                const effectiveCookUserId = draftCookUserId || null;
                const cookUser = effectiveCookUserId ? userMap.get(effectiveCookUserId) : null;
                const attendeeCount = resolveDayDinerCount(day, users, selectedMealType);
                const cookColors = getUserColorById(cookUser?.colorId, effectiveCookUserId);
                const isAssigned = Boolean(effectiveCookUserId);
                const isPlanned = Boolean(day.mainDishId || day.isLeftovers);
                const isAssignedToSelf = effectiveCookUserId
                  && (String(effectiveCookUserId) === String(user?.id || "") || String(effectiveCookUserId) === String(user?._id || ""));
                const canEdit = !locked && (isOwnerAdmin || isAssignedToSelf);
                const mainDish = day.mainDishId ? dishMap.get(day.mainDishId) : null;
                const isEmptyState = !isPlanned && !isEditing;
                const canShowAssignCta = !locked && !isPlanned && (canEdit || (!isAssigned && user));
                const randomDisabled = !dishesReadyForCurrentHousehold;
                const randomTitle = randomDisabled
                  ? "Actualizando platos del hogar..."
                  : "Sugerir plato";
                const canRerandomizeInView = canEdit && Boolean(day.mainDishId) && !day.isLeftovers;
                const assignmentFeedback = assignmentFeedbackByDay[dayKey] || null;
                const dayVisual = DAY_CARD_STYLES[index % DAY_CARD_STYLES.length];
                const cardColors = isPlanned
                  ? (isAssigned && cookUser
                    ? cookColors
                    : { background: dayVisual.background, text: dayVisual.color })
                  : { background: "var(--card-bg)", text: "var(--hf-text)" };
                const leftoversDishName = day?.leftoversSourceDishName
                  || (day?.leftoversSourceDishId ? dishMap.get(day.leftoversSourceDishId)?.name : "");
                const displayDishName = day?.isLeftovers
                  ? (leftoversDishName ? `Sobras - ${leftoversDishName}` : "Sobras")
                  : mainDish
                  ? (mainDish?.name || "").trim()
                  : "";
                const canDeletePlanning = canEdit;
                // Presentation-only derivations for the redesigned card
                const isToday = dayKey === todayDateKey;
                const dishCategoryKey = mainDish?.dishCategoryId?._id || mainDish?.dishCategoryId || "";
                const dishCategory = dishCategoryKey ? dishCategoryMap.get(String(dishCategoryKey)) : null;
                const dishCategoryCode = resolveCategoryCode(dishCategory);
                const dishEmoji = day.isLeftovers ? "♻️" : (CATEGORY_EMOJI_BY_CODE[dishCategoryCode] || "");
                const dishPhoto = [mainDish?.photoUrl, mainDish?.imageUrl, mainDish?.image, mainDish?.photo, mainDish?.recipe?.imageUrl]
                  .find((value) => typeof value === "string" && value.trim());
                const recipeIngredients = mainDish?.recipe?.ingredients?.length
                  ? mainDish.recipe.ingredients
                  : mainDish?.ingredients || [];
                const dishOrigin = mainDish ? getDishOrigin(mainDish) : null;
                const showOriginTag = Boolean(dishOrigin) && dishOrigin.type !== "user";
                const recipeSteps = Array.isArray(mainDish?.recipe?.steps) ? mainDish.recipe.steps : [];
                const recipeMinutes = Math.round(
                  recipeSteps.reduce((total, step) => total + (Number(step?.durationSeconds) || 0), 0) / 60
                );
                const recipeServings = attendeeCount || null;
                const hasDishStats = Boolean(recipeServings);
                const hasCookAccent = Boolean(isAssigned && cookUser);
                const cookAccent = hasCookAccent
                  ? `color-mix(in srgb, ${cookColors.text} 42%, ${cookColors.background})`
                  : "#d1d5db";
                const cookBadgeBg = hasCookAccent ? cookColors.background : "#f3f4f6";
                const cookBadgeText = hasCookAccent ? cookColors.text : "#6b7280";
                const baseIngredientExclusions = Array.isArray(day.baseIngredientExclusions)
                  ? day.baseIngredientExclusions.map((item) => normalizeExclusionKey(item))
                  : [];
                const baseExclusionSet = new Set(baseIngredientExclusions);
                const baseIngredientsRaw = mergeIngredientLists(mainDish?.ingredients || []);
                const baseIngredients = baseIngredientsRaw.filter((item) => {
                  const canonicalKey = normalizeExclusionKey(item?.canonicalName);
                  const idKey = item?.ingredientId ? normalizeExclusionKey(item.ingredientId) : "";
                  return !baseExclusionSet.has(canonicalKey) && !baseExclusionSet.has(idKey);
                });
                const extraIngredients = day.ingredientOverrides || [];
                const extraIngredientsValue =
                  extraIngredientsByDay[dayKey] ||
                  extraIngredients.map((item) => ({
                    ingredientId: item.ingredientId,
                    displayName: item.displayName,
                    canonicalName: item.canonicalName,
                    status: item.ingredientId ? "resolved" : "pending"
                  }));
                const mainDishQuery = mainDishQueries[dayKey] ?? mainDish?.name ?? "";
                const trimmedMainDishQuery = mainDishQuery.trim();
                const normalizedMainDishQuery = normalizeIngredientName(trimmedMainDishQuery);
                const mainDishTokens = normalizedMainDishQuery.split(" ").filter(Boolean);
                const filteredMainDishes = mainDishTokens.length
                  ? dishes.filter((dish) => {
                    const normalizedName = normalizeIngredientName(dish.name || "");
                    return mainDishTokens.every((token) => normalizedName.includes(token));
                  })
                  : [];
                const limitedMainDishes = filteredMainDishes.slice(0, MAX_DISH_RESULTS);
                const hasExactMainDishMatch = mainDishTokens.length
                  ? dishes.some(
                    (dish) => normalizeIngredientName(dish.name || "") === normalizedMainDishQuery
                  )
                  : false;
          const extrasOn = Boolean(extraIngredientsValue.length);
          const cardHeader = narrowHeader ? <DayCardHeader
            label={formattedDayLabel} planned={isPlanned} cook={cookUser} members={users}
            editable={canEdit || (!locked && isOwnerAdmin)} attendees={attendeeCount}
            onCook={id => updateDay(day, { cookUserId: id }, { returnErrorObject: true })}
            onAttendees={() => openAttendeeDialog(day, canManageAttendees)}
            onMenu={event => openDayCardMenu(dayKey, event.currentTarget)}
            menuOpen={dayCardMenu?.dayKey === dayKey}
          /> : (<div className="dc2-header">
                <div className="dc2-header-main">
                  <h3 className="dc2-day-name">
                    {!locked && isOwnerAdmin && isPlanned && !day.isLeftovers && !isEditing && (
                      <button type="button" className="lf-grip lf-swap-handle" {...bindSwapDrag(dayKey)}
                        aria-label="Intercambiar día" title="Arrastra a otro día o pulsa para intercambiar"
                        onClick={() => startSwapDialog(day)}>⠿</button>
                    )}
                    <span className="dc2-day-name-text">{dayTitlePrimary || formattedDayLabel}</span>
                    {dayTitleSecondary ? <span className="dc2-day-date">{dayTitleSecondary}</span> : null}
                    <span className={`dc2-plan-seal${isPlanned ? " is-planned" : ""}`} aria-label={isPlanned ? "Día planificado" : "Día sin plato"}>
                      {day.isLeftovers ? <ContainerIcon size={15}/> : isPlanned ? <Check size={13} aria-hidden="true" /> : null}
                    </span>
                    {selectedMealType === "dinner" && <Moon size={14} aria-hidden="true" />}
                    {isToday ? <span className="dc2-today-chip">Hoy</span> : null}
                    {dayKey < todayDateKey && <span className="dc2-today-chip">Ya pasó</span>}
                  </h3>
                  {locked && (isOwnerAdmin || isAssignedToSelf) && <button className="lf-history" type="button"
                    onClick={()=>setPastEdits(prev=>[...prev,dayKey])}>Editar día pasado</button>}
                  <div className="dc2-attendees">
                    <span className="dc2-attendees-text">
                      <UserLucide size={14} aria-hidden="true" /> {attendeeCount ? `${attendeeCount} ${attendeeCount === 1 ? "persona" : "personas"}` : "Sin comensales"}
                    </span>
                    <button type="button" className="dc2-attendees-edit"
                      onClick={() => openAttendeeDialog(day, canManageAttendees)}
                      aria-label={canManageAttendees ? "Editar comensales" : "Ver comensales"}
                      title={canManageAttendees ? "Editar comensales" : "Ver comensales"}>
                      {canManageAttendees ? <EditIcon /> : <EyeIcon />}
                    </button>
                    {!day.isLeftovers && !isEmptyState && showCookTiming ? <span className="dc2-cook-timing">Cocina el {day.cookTiming === "same_day" ? "mismo día" : "día anterior"}</span> : null}
                  </div>
                </div>
                <div className="dc2-header-actions">
                  {day.isLeftovers ? <span className="dc2-cook-badge lf-badge">SOBRAS</span> : isEditing && isOwnerAdmin ? <div className="kitchen-day-cook-block is-editing">{renderAssigneePicker(day, dayKey, cookUser)}</div> : (
                    <span className="dc2-cook-badge">
                      {isPlanned && cookUser ? <span className="dc2-cook-avatar" aria-hidden="true">{getUserInitialsFromProfile(cookUser.initials, cookUser._id || cookUser.id, cookUser.displayName)}</span> : null}
                      {(isPlanned && cookUser?.displayName) || "Sin cocinar"}
                    </span>
                  )}
                  {!day.isLeftovers && !isEditing && canDeletePlanning ? <button type="button" className="dc2-header-more"
                    onClick={(event) => openDayCardMenu(dayKey, event.currentTarget)} aria-haspopup="menu"
                    aria-expanded={dayCardMenu?.dayKey === dayKey} aria-label="Más acciones" title="Más acciones"><MoreHorizontal size={20} aria-hidden="true" /></button> : null}
                </div>
              </div>);
          return (
            <div
              key={day.date}
              id={`daycard-${dayKey}`}
              data-swap-day={dayKey}
              style={{
                "--day-card-bg": cardColors.background,
                "--day-card-text": cardColors.text,
                "--day-card-highlight": cardColors.text,
                "--dc2-accent": cookAccent,
                "--dc2-badge-bg": cookBadgeBg,
                "--dc2-badge-text": cookBadgeText,
                "--hf-anim-i": index
              }}
              className={`kitchen-card kitchen-day-card dc2 ${locked ? "lf-past" : ""} hf-anim-rise ${selectedDay === dayKey ? "is-selected" : ""} ${isToday ? "is-today" : ""} ${isEditing ? "is-editing" : ""} ${isEmptyState ? "is-empty" : ""} ${isPlanned ? "is-planned" : ""} ${previewDate === dayKey ? "is-flipped-card" : ""} ${assignmentFeedback ? "is-assignment-feedback" : ""} ${selectedMealType === "dinner" ? "is-dinner-mode" : ""}`}
              tabIndex={-1}
              ref={(node) => {
                if (!node) {
                  dayRefs.current.delete(dayKey);
                  return;
                }
                dayRefs.current.set(dayKey, node);
              }}
            >
              {(isEditing || isEmptyState) && cardHeader}
              {!isEditing ? (
                day.isLeftovers ? (
                  <div className={`dc2-flip-stage${previewDate === dayKey ? " is-flipped" : ""} lf-flip-stage`}>
                    <div className="dc2-flip-inner">
                      <div className="dc2-flip-face dc2-flip-front lf-snapshot"
                        onClick={event=>{if(!event.target.closest("button"))setPreviewDate(current=>current===dayKey?null:dayKey);}}>
                        {cardHeader}
                        <LeftoverBody day={day} busy={dayStatus[dayKey]==="saving"}
                          change={!locked && (canEdit || !isAssigned) ? ()=>setLeftoverDay(day) : null}
                          remove={()=>removeLeftovers(day)}/>
                      </div>
                      <div className="dc2-flip-face dc2-flip-back lf-snapshot-back" onClick={()=>setPreviewDate(null)}>
                        <div className="dc2-context">{formattedDayLabel} · Cena</div>
                        <div className="dc2-back-heading"><strong>Sobras</strong></div>
                        <LeftoverBody day={day}/>
                        <ul className="dc2-back-ingredients lf-origin-list">
                          {snapshot(day).leftoverSources.map((source,index)=><li key={index}>
                            <span>{source.dishName}<small>{formatDateLabel(source.date)} · {source.mealType==="dinner"?"Cena":"Comida"} · {Math.max(0,Math.floor((Date.parse(day.date)-Date.parse(source.date))/86400000))} días en la nevera</small></span>
                          </li>)}
                          {!snapshot(day).leftoverSources.length && <li>Sin plato de origen guardado.</li>}
                          {snapshot(day).leftoverText && <li><span>{snapshot(day).leftoverText}</span></li>}
                        </ul>
                        <div className="dc2-back-meta">Las sobras no añaden ingredientes a la compra.</div>
                      </div>
                    </div>
                  </div>
                ) : isEmptyState ? (
                  <div className="dc2-empty">
                    {isAssigning ? (
                      <div className="dc2-assign-flow">
                        <label className="kitchen-field dc2-assign-field">
                          <span className="kitchen-label">Plato principal</span>
                          <div className="kitchen-edit-main-dish-row">
                            <div className="kitchen-ingredient-search">
                              <input
                                ref={(node) => {
                                  if (!node) {
                                    mainDishRefs.current.delete(dayKey);
                                    return;
                                  }
                                  mainDishRefs.current.set(dayKey, node);
                                }}
                                className="kitchen-input"
                                value={mainDishQuery}
                                placeholder="Busca un plato..."
                                onFocus={() => setMainDishOpen((prev) => ({ ...prev, [dayKey]: true }))}
                                onBlur={() => {
                                  const trimmed = mainDishQuery.trim();
                                  const normalized = normalizeIngredientName(trimmed);
                                  const match = dishes.find(
                                    (dish) => normalizeIngredientName(dish.name || "") === normalized
                                  );
                                  if (match) {
                                    applyMainDishSelection(day, match._id, match.name, {
                                      closeOnSuccess: true,
                                      assignSelfIfUnassigned: true
                                    });
                                    setMainDishQueries((prev) => ({ ...prev, [dayKey]: match.name }));
                                  }
                                  setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                                }}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setMainDishQueries((prev) => ({ ...prev, [dayKey]: value }));
                                  setMainDishOpen((prev) => ({ ...prev, [dayKey]: true }));
                                }}
                              />
                              {mainDishOpen[dayKey] ? (
                                <div className="kitchen-suggestion-list is-scrollable">
                                  {mainDishTokens.length ? (
                                    <>
                                      {limitedMainDishes.length ? (
                                        limitedMainDishes.map((dish) => (
                                          <button
                                            className="kitchen-suggestion"
                                            key={dish._id}
                                            type="button"
                                            onMouseDown={(event) => {
                                              event.preventDefault();
                                              applyMainDishSelection(day, dish._id, dish.name, {
                                                closeOnSuccess: true,
                                                assignSelfIfUnassigned: true
                                              });
                                              setMainDishQueries((prev) => ({ ...prev, [dayKey]: dish.name }));
                                              setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                                            }}
                                          >
                                            <span className="kitchen-suggestion-name">{dish.name}</span>
                                          </button>
                                        ))
                                      ) : !hasExactMainDishMatch && trimmedMainDishQuery ? (
                                        <button
                                          className="kitchen-suggestion is-create"
                                          type="button"
                                          onMouseDown={(event) => {
                                            event.preventDefault();
                                            setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                                            openDishModal(dayKey, trimmedMainDishQuery);
                                          }}
                                        >
                                          Crear nuevo plato "{trimmedMainDishQuery}"
                                        </button>
                                      ) : (
                                        <div className="kitchen-muted kitchen-suggestion-empty">Sin coincidencias.</div>
                                      )}
                                    </>
                                  ) : (
                                    <div className="kitchen-muted kitchen-suggestion-empty">
                                      Escribe para buscar...
                                    </div>
                                  )}
                                </div>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              className="dc2-empty-random"
                              onClick={() => handleRandomAssignCta(day, canEdit, isAssigned)}
                              disabled={randomDisabled}
                              aria-label="Sugerir plato"
                              title={randomTitle}
                            >
                              <DiceIcon />
                            </button>
                            {canUseFullWeekRandomization ? (
                              <button
                                type="button"
                                className="dc2-empty-random is-expand"
                                onClick={() => openRandomizeMenu({ day, canEdit, isAssigned })}
                                disabled={randomDisabled}
                                aria-label="Opciones de randomizacion"
                                title="Mas opciones"
                              >
                                <ChevronDownIcon width="14" height="14" />
                              </button>
                            ) : null}
                          </div>
                        </label>
                        <button
                          type="button"
                          className="dc2-assign-cancel"
                          onClick={() => closeDayAssignmentState(dayKey)}
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                    <div className="dc2-empty-illustration" aria-hidden="true">
                      <svg viewBox="0 0 40 40" role="presentation">
                        <circle cx="20" cy="20" r="13.5" fill="none" stroke="currentColor" strokeWidth="1.25" />
                        <circle cx="20" cy="20" r="9.5" fill="none" stroke="currentColor" strokeWidth=".9" opacity=".55" />
                        <path d="M4 12v8m-2-8v4m4-4v4m-2 4v12M36 12c-3 2-4 5-4 9h4v11m0-20v9" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>
                    <p className="dc2-empty-message">Aún no hay plato</p>
                    <p className="dc2-empty-copy">El {dayTitlePrimary.toLowerCase()} está libre. Elige algo rico y queda hecho.</p>
                    {canShowAssignCta ? <div className="dc2-empty-actions">
                      <div className="lf-entry">
                      <ActionButton keepLayout variant="primary" type="button" className="dc2-empty-cta" data-tour-id="planning-add-dish"
                        onClick={() => handleAssignCta(day, canEdit, isAssigned)}>{selectedMealType==="dinner"?"＋ Añadir plato":"＋ Escribir o buscar un plato"}</ActionButton>
                      {selectedMealType==="dinner" && <ActionButton keepLayout variant="primary" type="submit" className="dc2-empty-cta" onClick={()=>setLeftoverDay(day)}><ContainerIcon/> Cenar sobras</ActionButton>}
                      </div>
                      <div className="dc2-empty-secondary">
                        <button type="button" onClick={() => setAlternativeDate(dayKey)} disabled={randomDisabled} title="Ver sugerencias para este día"><BookOpen size={14} aria-hidden="true" /> Sugerencias para ti</button>
                        <span aria-hidden="true">·</span>
                        <button type="button" onClick={() => handleRandomAssignCta(day, canEdit, isAssigned, { unrestricted: true })} disabled={randomDisabled} title="Asignar un plato al azar"><DiceIcon /> Al azar</button>
                      </div>
                    </div> : null}
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <div className={`dc2-flip-stage${previewDate === dayKey ? " is-flipped" : ""}`} onPointerLeave={previewDate === dayKey ? closeFlipSoon : undefined} onPointerEnter={()=>clearTimeout(flipCloseTimer.current)}>
                    <div className="dc2-flip-inner">
                    <div className="dc2-flip-face dc2-flip-front" inert={previewDate === dayKey ? "" : undefined}>
                    {cardHeader}
                    <div className="dc2-dish" role="button" tabIndex={0} aria-label="Girar tarjeta para ver ingredientes" onClick={() => setPreviewDate(current => current === dayKey ? null : dayKey)} onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setPreviewDate(current => current === dayKey ? null : dayKey); } }}>
                      <div className="dc2-dish-hero">
                        {!narrowHeader && dishPhoto ? <img src={dishPhoto} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : null}
                        <span className="dc2-dish-fallback" aria-hidden={dishPhoto ? "true" : undefined}>{narrowHeader ? <CategoryThumbnail category={dishCategory || mainDish?.dishCategoryId} item={mainDish} /> : dishEmoji || (displayDishName || "?").slice(0, 1).toLocaleUpperCase("es-ES")}</span>
                      </div>
                      <div className="dc2-dish-title-row">
                        <h4 className="dc2-dish-name">
                          {displayDishName || "Sin plato"}
                        </h4>
                        {canRerandomizeInView ? (
                          <button
                            type="button"
                            className="dc2-title-rerandom lf-swipe"
                            onPointerDown={event => {
                              swipeStart.current = event.clientX;
                              event.currentTarget.setPointerCapture(event.pointerId);
                            }}
                            onPointerCancel={() => { swipeStart.current = null; }}
                            onPointerUp={event => {
                              if (swipeStart.current != null && Math.abs(event.clientX - swipeStart.current) > 36) setAlternativeDate(dayKey);
                              swipeStart.current = null;
                            }}
                            onClick={() => setAlternativeDate(dayKey)}
                            disabled={randomDisabled}
                            aria-label="Cambiar plato"
                            title="Pulsa o desliza para elegir otra opción"
                          >
                            <DiceIcon />
                          </button>
                        ) : null}
                      </div>
                      {assignmentFeedback ? (
                        <span
                          key={assignmentFeedback.token}
                          role="status"
                          aria-live="polite"
                          style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap" }}
                        >
                          Plato asignado
                        </span>
                      ) : null}
                      {narrowHeader || dishCategory?.name || recipeMinutes > 0 || hasDishStats || showOriginTag ? (
                        <div className="dc2-dish-tags">
                          {dishCategory?.name ? (
                            <span className="dc2-tag">{dishCategory.name}</span>
                          ) : null}
                          {recipeMinutes > 0 ? (
                            <span className="dc2-tag">{recipeMinutes} min</span>
                          ) : null}
                          {hasDishStats ? <span className="dc2-tag">{recipeServings} {recipeServings === 1 ? "ración" : "raciones"}</span> : null}
                          {narrowHeader && <span className="dc2-tag">{recipeIngredients.length} {recipeIngredients.length === 1 ? "ingrediente" : "ingredientes"}</span>}
                          {showOriginTag ? (
                            <span className={`dc2-tag ${dishOrigin.type === "master" || dishOrigin.type === "catalog" ? "is-brand" : ""}`}>
                              {dishOrigin.type === "catalog" ? "Catálogo" : dishOrigin.label}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                      <button className="dc2-ingredients-toggle" type="button" aria-expanded={previewDate === dayKey}
                        onClick={event => { event.stopPropagation(); setPreviewDate(prev => prev === dayKey ? null : dayKey); }}>
                        <RotateCw size={15} aria-hidden="true" /><span>Ingredientes</span>
                      </button>
                    </div>
                    <div className="dc2-actions">
                      <ActionButton keepLayout variant="tint"
                        type="button"
                        className="dc2-btn dc2-btn-recipe"
                        onClick={event => openDetail(event.currentTarget.closest(".kitchen-day-card"), () => setRecipeModal({ dish: mainDish, servings: attendeeCount || null, contextLabel: `${dayTitlePrimary || formattedDayLabel}, ${dayMealType(day) === "dinner" ? "cena" : "comida"}` }))}
                        aria-label="Ver receta e ingredientes"
                      >
                        <BookIcon /> <span>Ver receta</span>
                      </ActionButton>
                      {canEdit ? (
                        <ActionButton keepLayout variant="secondary"
                          type="button"
                          className="dc2-btn dc2-btn-edit"
                          onClick={() => setAlternativeDate(dayKey)}
                          aria-label="Cambiar plato"
                        >
                          <EditIcon /> <span>Cambiar plato</span>
                        </ActionButton>
                      ) : null}
                    </div>
                    </div>
                    <div className="dc2-flip-face dc2-flip-back" inert={previewDate !== dayKey ? "" : undefined} onClick={event => { if (!event.target.closest(".dc2-back-recipe")) setPreviewDate(null); }}>
                      <div className="dc2-context">{formattedDayLabel} · {displayDishName}</div>
                      <div className="dc2-back-heading"><strong>Ingredientes</strong></div>
                      <div className="dc2-back-meta">{recipeMinutes ? `${recipeMinutes} min` : "Tiempo sin indicar"} · {recipeSteps.length} {recipeSteps.length === 1 ? "paso" : "pasos"} · {recipeServings || "—"} {recipeServings === 1 ? "ración" : "raciones"}</div>
                      <ul className="dc2-back-ingredients">
                        {recipeIngredients.length ? recipeIngredients.map((item, ingredientIndex) => <li key={`${item.ingredientId || item.displayName || item.name || "ingredient"}-${ingredientIndex}`}>
                          <span>{item.displayName || item.name || "Ingrediente"}</span><strong>{displayIngredientQuantity(item, getRecipeBaseServings(mainDish), recipeServings)}</strong>
                        </li>) : <li className="dc2-back-empty">No hay ingredientes guardados para este plato.</li>}
                      </ul>
                      <div className="dc2-back-actions">
                        <button type="button" className="dc2-back-recipe" onClick={event => openDetail(event.currentTarget.closest(".kitchen-day-card"), () => setRecipeModal({ dish: mainDish, servings: attendeeCount || null, contextLabel: `${dayTitlePrimary || formattedDayLabel}, ${dayMealType(day) === "dinner" ? "cena" : "comida"}` }))}><BookIcon /> Ver receta</button>
                        
                      </div>
                    </div>
                    </div>
                    </div>
                  </>
                )
              ) : (
                <>
                  <div className="dc2-edit-panel-head"><h4>Editar {dayTitlePrimary} {dayTitleSecondary}</h4></div>
                  <div className="dc2-edit-field dc2-edit-servings"><span className="kitchen-label">Comensales</span><button type="button" className="kitchen-input" onClick={() => openAttendeeDialog(day, canManageAttendees)}>{attendeeCount} {attendeeCount === 1 ? "persona" : "personas"} · Editar</button></div>
                    <label className="kitchen-field">
                      <span className="kitchen-label">Plato principal</span>
                      <div className="kitchen-edit-main-dish-row">
                      <div className="kitchen-ingredient-search">
                      <input
                        ref={(node) => {
                          if (!node) {
                            mainDishRefs.current.delete(dayKey);
                            return;
                          }
                          mainDishRefs.current.set(dayKey, node);
                        }}
                        className="kitchen-input"
                        value={mainDishQuery}
                        placeholder="Busca un plato…"

                        onFocus={() => setMainDishOpen((prev) => ({ ...prev, [dayKey]: true }))}
                        onBlur={() => {
                          const trimmed = mainDishQuery.trim();
                          const normalized = normalizeIngredientName(trimmed);
                          const match = dishes.find(
                            (dish) => normalizeIngredientName(dish.name || "") === normalized
                          );
                          if (!trimmed) {
                            applyMainDishSelection(day, null, "", {
                              closeOnSuccess: assigningDayKey === dayKey
                            });
                            setMainDishQueries((prev) => ({ ...prev, [dayKey]: "" }));
                          } else if (match) {
                            applyMainDishSelection(day, match._id, match.name, {
                              closeOnSuccess: assigningDayKey === dayKey,
                              assignSelfIfUnassigned: assigningDayKey === dayKey
                            });
                            setMainDishQueries((prev) => ({ ...prev, [dayKey]: match.name }));
                          } else {
                            setMainDishQueries((prev) => ({
                              ...prev,
                              [dayKey]: mainDish?.name || ""
                            }));
                          }
                          setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                        }}
                        onChange={(event) => {
                          const value = event.target.value;
                          setMainDishQueries((prev) => ({ ...prev, [dayKey]: value }));
                          setMainDishOpen((prev) => ({ ...prev, [dayKey]: true }));
                        }}
                      />
                      {mainDishOpen[dayKey] ? (
                        <div className="kitchen-suggestion-list is-scrollable">
                          {mainDishTokens.length ? (
                            <>
                              <button
                                className="kitchen-suggestion"
                                type="button"
                                onMouseDown={(event) => {
                                  event.preventDefault();
                                  applyMainDishSelection(day, null, "", {
                                    closeOnSuccess: true
                                  });
                                  setMainDishQueries((prev) => ({ ...prev, [dayKey]: "" }));
                                  setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                                }}
                              >
                                Sin plato
                              </button>
                              {limitedMainDishes.length ? (
                                limitedMainDishes.map((dish) => (
                                  <button
                                    className="kitchen-suggestion"
                                    key={dish._id}
                                    type="button"
                                    onMouseDown={(event) => {
                                      event.preventDefault();
                                      applyMainDishSelection(day, dish._id, dish.name, {
                                        closeOnSuccess: true,
                                        assignSelfIfUnassigned: assigningDayKey === dayKey
                                      });
                                      setMainDishQueries((prev) => ({ ...prev, [dayKey]: dish.name }));
                                      setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                                    }}
                                  >
                                    <span className="kitchen-suggestion-name">{dish.name}</span>
                                  </button>
                                ))
                              ) : !hasExactMainDishMatch && trimmedMainDishQuery ? (
                                <button
                                  className="kitchen-suggestion is-create"
                                  type="button"
                                  onMouseDown={(event) => {
                                    event.preventDefault();
                                    setMainDishOpen((prev) => ({ ...prev, [dayKey]: false }));
                                    openDishModal(dayKey, trimmedMainDishQuery);
                                  }}
                                >
                                  Crear nuevo plato "{trimmedMainDishQuery}"
                                </button>
                              ) : (
                                <div className="kitchen-muted kitchen-suggestion-empty">Sin coincidencias.</div>
                              )}
                            </>
                          ) : (
                            <div className="kitchen-muted kitchen-suggestion-empty">
                              Escribe para buscar...
                            </div>
                          )}
                        </div>
                      ) : null}
                      </div>
                      <button
                        type="button"
                        className="kitchen-day-icon-action kitchen-day-edit-inline-action"
                        onClick={() => handleRandomAssignCta(day, canEdit, isAssigned, { unrestricted: true })}
                        disabled={randomDisabled}
                        aria-label="Asignar plato aleatorio"
                        title={randomTitle}
                      >
                        <DiceIcon />
                      </button>
                      {canUseFullWeekRandomization ? (
                        <button
                          type="button"
                          className="kitchen-day-icon-action kitchen-day-random-expand-inline"
                          onClick={() => openRandomizeMenu({ day, canEdit, isAssigned })}
                          disabled={randomDisabled}
                          aria-label="Opciones de sugerencias"
                          title="Más opciones"
                        >
                          <ChevronDownIcon width="13" height="13" />
                        </button>
                      ) : null}
                      </div>
                    </label>
                  <div className="kitchen-day-ingredients">
                    <span className="kitchen-label">Ingredientes</span>
                    <div className="kitchen-day-ingredient-pills">
                      {baseIngredients.length || extraIngredientsValue.length ? (
                        <>
                          {baseIngredients.map((item) => (
                            <button
                              key={`base-${item.ingredientId || item.canonicalName || item.displayName}`}
                              type="button"
                              className="kitchen-ingredient-pill is-removable"
                              onClick={() => {
                                const canonicalKey = normalizeExclusionKey(item?.canonicalName);
                                const idKey = item?.ingredientId ? normalizeExclusionKey(item.ingredientId) : "";
                                const nextExclusions = Array.from(
                                  new Set([
                                    ...(Array.isArray(day.baseIngredientExclusions) ? day.baseIngredientExclusions : []),
                                    ...(canonicalKey ? [canonicalKey] : []),
                                    ...(idKey ? [idKey] : [])
                                  ].map((value) => normalizeExclusionKey(value)).filter(Boolean))
                                );
                                setPlan((prevPlan) => {
                                  if (!prevPlan?.days) return prevPlan;
                                  return {
                                    ...prevPlan,
                                    days: prevPlan.days.map((entry) => {
                                      const entryDayKey = entry?.date?.slice?.(0, 10)
                                        || (entry?.date ? new Date(entry.date).toISOString().slice(0, 10) : "");
                                      if (entryDayKey !== dayKey) return entry;
                                      return { ...entry, baseIngredientExclusions: nextExclusions };
                                    })
                                  };
                                });
                                updateDay(day, { baseIngredientExclusions: nextExclusions });
                              }}
                            >
                              {item.displayName}
                              <span aria-hidden="true">×</span>
                            </button>
                          ))}
                          {extraIngredientsValue.map((item) => (
                            <button
                              key={`extra-${item.ingredientId || item.canonicalName || item.displayName}`}
                              type="button"
                              className="kitchen-ingredient-pill is-extra is-removable"
                              onClick={() => {
                                const nextExtras = extraIngredientsValue.filter((entry) => {
                                  const left = String(entry.ingredientId || entry.canonicalName || entry.displayName);
                                  const right = String(item.ingredientId || item.canonicalName || item.displayName);
                                  return left !== right;
                                });
                                setExtraIngredientsByDay((prev) => ({ ...prev, [dayKey]: nextExtras }));
                                const overrides = nextExtras
                                  .map((entry) => ({
                                    displayName: entry.displayName,
                                    canonicalName: entry.canonicalName,
                                    ...(entry.ingredientId ? { ingredientId: entry.ingredientId } : {})
                                  }))
                                  .filter((entry) => entry.displayName && entry.canonicalName);
                                updateDay(day, { ingredientOverrides: overrides });
                              }}
                            >
                              {item.displayName}
                              <span aria-hidden="true">×</span>
                            </button>
                          ))}
                        </>
                      ) : (
                        <span className="kitchen-muted">Sin ingredientes.</span>
                      )}
                    </div>
                  </div>

                  {!addIngredientsOpen[dayKey] ? (
                    <button
                      type="button"
                      className="dc2-edit-add-btn"
                      onClick={() => setAddIngredientsOpen((prev) => ({ ...prev, [dayKey]: true }))}
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                      Añadir ingredientes
                    </button>
                  ) : (
                    <div className="kitchen-field kitchen-day-ingredients">
                      <IngredientPicker
                        value={extraIngredientsValue}
                        showChipList={false}
                        onChange={(next) => {
                          setExtraIngredientsByDay((prev) => ({ ...prev, [dayKey]: next }));
                          const overrides = next
                            .map((item) => ({
                              displayName: item.displayName,
                              canonicalName: item.canonicalName,
                              ...(item.ingredientId ? { ingredientId: item.ingredientId } : {})
                            }))
                            .filter((item) => item.displayName && item.canonicalName);
                          updateDay(day, { ingredientOverrides: overrides });
                        }}
                        categories={categories}
                        onCategoryCreated={handleCategoryCreated}
                      />
                    </div>
                  )}
                  <div className="dc2-edit-toolbar">
                    <button
                      type="button"
                      className="dc2-edit-save-btn"
                      onClick={() => stopEditingDay(dayKey)}
                      aria-label="Guardar"
                    >
                      <SaveIcon /> <span>Guardar</span>
                    </button>
                    <div className="dc2-edit-secondary-row">
                      <ActionButton keepLayout variant="primary"
                        type="button"
                        className="dc2-edit-btn"
                        onClick={() => stopEditingDay(dayKey)}
                        aria-label="Cancelar edición"
                      >
                        <CloseIcon /> <span>Cancelar</span>
                      </ActionButton>
                      {isOwnerAdmin ? (
                        <ActionButton keepLayout variant="primary"
                          type="button"
                          className="dc2-edit-btn"
                          onClick={() => requestMoveDayAssignment(day)}
                          aria-label="Mover a otro día"
                        >
                          <SwapIcon /> <span>Cambiar</span>
                        </ActionButton>
                      ) : null}
                      {canDeletePlanning ? (
                        <>
                          <div className="dc2-edit-divider" aria-hidden="true" />
                          <ActionButton keepLayout variant="destructive"
                            type="button"
                            className="dc2-edit-btn is-danger"
                            onClick={() => requestRemoveDayAssignment(day)}
                            aria-label="Eliminar plato de la planificación"
                            title="Eliminar plato de la planificación"
                          >
                            <TrashIcon />
                          </ActionButton>
                        </>
                      ) : null}
                    </div>
                  </div>
                </>
              )}
              <div className="kitchen-day-feedback" aria-live="polite">
                {dayStatus[dayKey] === "saving" ? (
                  <span className="kitchen-day-feedback-text saving">Guardando...</span>
                ) : null}
                {dayStatus[dayKey] === "saved" ? (
                  <span className="kitchen-day-feedback-text saved">Guardado</span>
                ) : null}
                {dayErrors[dayKey] ? (
                  <span className="kitchen-day-feedback-text error" role="alert">{dayErrors[dayKey]}</span>
                ) : null}
              </div>
            </div>
          );
              })}
            </div>
            {showCarouselControls ? (
              <button
                className="kitchen-week-carousel-arrow is-right"
                type="button"
                onClick={() => handleCarouselScroll(1)}
                aria-label="Mostrar día siguiente"
              >
                <ChevronIcon className="kitchen-week-carousel-arrow-icon is-next" />
              </button>
            ) : null}
          </div>
          {dayKeys.length > 1 ? (
            <div className="kitchen-week-carousel-dots" role="tablist" aria-label="Días de la semana">
              {dayKeys.map((key, index) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  className={`kitchen-week-carousel-dot ${displayedDayIndex === index ? "is-active" : ""}`}
                  onClick={() => handleSelectDay(key)}
                  aria-label={`Ir a ${formatDateLabel(key)}`}
                  aria-selected={displayedDayIndex === index}
                  aria-current={displayedDayIndex === index ? "true" : undefined}
                />
              ))}
            </div>
          ) : null}
          {isOwnerAdmin && plan && !isNavLoading && !loadError ? (
            <div className="kitchen-week-delete-row">
              {narrowHeader ? <button type="button" className="week-delete-quiet"
                disabled={weekDeleteBusy || weekendBusy || weekRandomizing}
                onClick={() => { setWeekDeleteStatus(null); setWeekDeleteConfirmOpen(true); }}>
                <Trash2 size={16} aria-hidden="true" /> Borrar semana
              </button> : <HoldToConfirm key={weekScope}
                label={`Borrar semana de ${selectedMealType === "dinner" ? "cenas" : "comidas"}`}
                busy={weekDeleteBusy} disabled={weekendBusy || weekRandomizing}
                onConfirm={handleConfirmWeekDelete} onAccessibleConfirm={() => { setWeekDeleteStatus(null); setWeekDeleteConfirmOpen(true); }}/>}
              {weekDeleteStatus && !weekDeleteConfirmOpen && <div className={`lf-week-delete-status ${weekDeleteStatus.type}`} role={weekDeleteStatus.type === "error" ? "alert" : "status"}>
                <span>{weekDeleteStatus.message}</span>
                {weekDeleteStatus.undoSnapshot && <button type="button" className="lf-week-delete-undo" onClick={handleUndoWeekDelete} disabled={weekDeleteBusy}>Deshacer</button>}
              </div>}
            </div>
          ) : null}
        </div>
      </div>
      {dayCardMenu ? (() => {
        const menuDay = visibleDays.find((entry) => entry?.date?.slice(0, 10) === dayCardMenu.dayKey);
        if (!menuDay) return null;
        const menuDish = menuDay.mainDishId ? dishMap.get(menuDay.mainDishId) : null;
        const menuLeftoversName = menuDay?.leftoversSourceDishName
          || (menuDay?.leftoversSourceDishId ? dishMap.get(menuDay.leftoversSourceDishId)?.name : "");
        const menuDishName = menuDay?.isLeftovers
          ? (menuLeftoversName ? `Sobras - ${menuLeftoversName}` : "Sobras")
          : (menuDish?.name || "Plato del día");
        const menuCookId = normalizeCookUserId(menuDay.cookUserId);
        const menuAssignedToSelf = menuCookId
          && (String(menuCookId) === String(user?.id || "") || String(menuCookId) === String(user?._id || ""));
        const menuCanDelete = isOwnerAdmin || menuAssignedToSelf;
        const handleMenuSwap = () => {
          closeDayCardMenu();
          startSwapDialog(menuDay);
        };
        const handleMenuDelete = () => {
          closeDayCardMenu();
          requestRemoveDayAssignment(menuDay);
        };
        const menuItems = (
          <>
            {menuCanDelete ? (
              <button type="button" className="dfc-menuitem" role="menuitem" onClick={() => { closeDayCardMenu(); startEditingDay(menuDay); }}>
                <span className="dc2-menu-item-icon" aria-hidden="true"><EditIcon /></span>
                Editar detalles del día
              </button>
            ) : null}
            {isOwnerAdmin ? (
              <button type="button" className="dfc-menuitem" role="menuitem" onClick={handleMenuSwap}>
                <span className="dc2-menu-item-icon" aria-hidden="true"><SwapIcon /></span>
                Intercambiar con otro día
              </button>
            ) : null}
            {isOwnerAdmin && menuCanDelete ? <div className="dc2-menu-separator" role="separator" /> : null}
            {menuCanDelete ? (
              <button type="button" className="dfc-menuitem dfc-menuitem--danger" role="menuitem" onClick={handleMenuDelete}>
                <span className="dc2-menu-item-icon" aria-hidden="true"><TrashIcon /></span>
                Eliminar del día
              </button>
            ) : null}
          </>
        );
        return (
          <OriginMenu anchor={dayCardMenu.anchor} onClose={closeDayCardMenu} label={`Acciones de ${menuDishName}`}>{menuItems}</OriginMenu>
        );
      })() : null}
      {attendeeDialogDay ? (
        <div className="kitchen-modal-backdrop" role="presentation">
          <div
            className="kitchen-modal kitchen-attendee-modal"
            role="dialog"
            aria-modal="true"
            aria-label={attendeeDialogEditable ? "Editar comensales" : "Quien come este dia"}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="kitchen-modal-header kitchen-attendee-modal-header">
              <h3>{attendeeDialogEditable ? "Editar comensales" : "Quien come este dia"}</h3>
              <button
                type="button"
                className="kitchen-ui-sheet-close"
                onClick={closeAttendeeDialog}
                aria-label="Cerrar modal"
                title="Cerrar"
                disabled={attendeeDialogBusy}
              >
                <CloseIcon />
              </button>
            </div>
            {attendeeDialogError ? <p className="kitchen-inline-error">{attendeeDialogError}</p> : null}
            {attendeeDialogEditable ? (
              <>
                <div className="kitchen-attendee-list" role="list">
                  {attendeeDialogMembers.map((member) => {
                    const memberId = String(member.id);
                    const checked = attendeeDraftIds.includes(memberId);
                    const initials = getUserInitialsFromProfile(member.initials, member.id, member.displayName);
                    const colors = getUserColorById(member.colorId, member.id);
                    return (
                      <label key={`attendee-option-${memberId}`} className="kitchen-attendee-row" role="listitem">
                        <span
                          className="kitchen-attendee-avatar"
                          style={{ background: colors.background, color: colors.text }}
                          aria-hidden="true"
                        >
                          {initials || "?"}
                        </span>
                        <span className="kitchen-attendee-name">{member.displayName || "Sin nombre"}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAttendeeDraft(memberId)}
                          disabled={attendeeDialogBusy}
                          aria-label={`Incluir a ${member.displayName || "usuario"} como comensal`}
                        />
                      </label>
                    );
                  })}
                </div>
                <div className="kitchen-extra-guests-panel">
                  <div>
                    <span className="kitchen-label">Invitados extra</span>
                    <p className="kitchen-muted">Personas sin cuenta en el hogar.</p>
                  </div>
                  <div className="kitchen-extra-guests-stepper">
                    <button
                      type="button"
                      className="kitchen-day-icon-action"
                      onClick={() => setAttendeeDraftExtraGuests((prev) => Math.max(0, prev - 1))}
                      disabled={attendeeDialogBusy || attendeeDraftExtraGuests <= 0}
                      aria-label="Reducir invitados"
                    >
                      -
                    </button>
                    <span className="kitchen-extra-guests-count">{attendeeDraftExtraGuests}</span>
                    <button
                      type="button"
                      className="kitchen-day-icon-action"
                      onClick={() => setAttendeeDraftExtraGuests((prev) => Math.min(20, prev + 1))}
                      disabled={attendeeDialogBusy || attendeeDraftExtraGuests >= 20}
                      aria-label="Aumentar invitados"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className={`kitchen-attendee-total ${attendeeDraftTotal === 0 ? "is-empty" : ""}`}>
                  {attendeeDraftTotal === 0
                    ? "Nadie esta asignado a este plato"
                    : `Comen ${attendeeDraftTotal} ${attendeeDraftTotal === 1 ? "persona" : "personas"}`}
                </div>
              </>
            ) : (
              <div className="kitchen-attendee-list is-readonly" role="list">
                {attendeeDialogSelectedMembers.length ? attendeeDialogSelectedMembers.map((member) => {
                  const initials = getUserInitialsFromProfile(member.initials, member.id, member.displayName);
                  const colors = getUserColorById(member.colorId, member.id);
                  return (
                    <div key={`attendee-view-${member.id}`} className="kitchen-attendee-row" role="listitem">
                      <span
                        className="kitchen-attendee-avatar"
                        style={{ background: colors.background, color: colors.text }}
                        aria-hidden="true"
                      >
                        {initials || "?"}
                      </span>
                      <span className="kitchen-attendee-name">{member.displayName || "Sin nombre"}</span>
                    </div>
                  );
                }) : (attendeeDraftExtraGuests > 0 ? null : <p className="kitchen-muted">Sin comensales para este dia.</p>)}
                {attendeeDraftExtraGuests > 0 ? (
                  <div className="kitchen-attendee-row" role="listitem">
                    <span className="kitchen-attendee-avatar" aria-hidden="true">+</span>
                    <span className="kitchen-attendee-name">
                      {attendeeDraftExtraGuests} invitado{attendeeDraftExtraGuests === 1 ? "" : "s"} extra
                    </span>
                  </div>
                ) : null}
              </div>
            )}
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={closeAttendeeDialog}
                disabled={attendeeDialogBusy}
              >
                {attendeeDialogEditable ? "Cancelar" : "Cerrar"}
              </ActionButton>
              {attendeeDialogEditable ? (
                <ActionButton keepLayout variant="primary" loading={attendeeDialogBusy}
                  type="button"
                  className="kitchen-button"
                  onClick={saveAttendeeDialog}
                  disabled={attendeeDialogBusy}
                >
                  {attendeeDialogBusy ? "Guardando..." : "Guardar"}
                </ActionButton>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {randomizeMenuOpen && randomizeDayContext ? (
        <div
          className="kitchen-modal-backdrop kitchen-randomize-menu-backdrop"
          role="presentation"
          onClick={() => { if (!weekRandomizing) closeRandomizeMenu(); }}
        >
          <div
            className="kitchen-randomize-menu"
            role="dialog"
            aria-modal="true"
            aria-label={randomizeDayContext ? "Opciones de sugerencias del día" : "Opciones de sugerencias de semana"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="kitchen-randomize-menu-header">
              <span className="kitchen-randomize-menu-title">
                {randomizeDayContext ? "Sugerir plato" : "Proponer menú semanal"}
              </span>
              <button
                type="button"
                className="kitchen-randomize-menu-close"
                onClick={() => { setRandomizeMenuOpen(false); setRandomizeDayContext(null); }}
                aria-label="Cerrar"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6l-12 12" />
                </svg>
              </button>
            </div>
            <button
              type="button"
              className="kitchen-randomize-menu-option"
              disabled={weekRandomizing}
              onClick={() => {
                setRandomizeMenuOpen(false);
                if (randomizeDayContext) {
                  handleRandomAssignCta(randomizeDayContext.day, randomizeDayContext.canEdit, randomizeDayContext.isAssigned, { mode: "all" });
                  setRandomizeDayContext(null);
                } else {
                  handleConfirmWeekRandomize("all");
                }
              }}
            >
              <DiceIcon width="18" height="18" />
              <span>Usar todos los platos</span>
            </button>
            <button
              type="button"
              className="kitchen-randomize-menu-option"
              disabled={weekRandomizing}
              onClick={() => {
                setCatalogPickerOpen(true);
                loadInstalledPacks();
              }}
            >
              <PackageIcon width="18" height="18" />
              <span>Del catálogo...</span>
            </button>
            <button
              type="button"
              className="kitchen-randomize-menu-option"
              disabled={weekRandomizing}
              onClick={() => {
                setRandomizeMenuOpen(false);
                if (randomizeDayContext) {
                  handleRandomAssignCta(randomizeDayContext.day, randomizeDayContext.canEdit, randomizeDayContext.isAssigned, { mode: "mine" });
                  setRandomizeDayContext(null);
                } else {
                  handleConfirmWeekRandomize("mine");
                }
              }}
            >
              <UserIcon width="18" height="18" />
              <span>Solo mis platos</span>
            </button>
          </div>
        </div>
      ) : null}
      {catalogPickerOpen ? (
        <div
          className="kitchen-modal-backdrop"
          role="presentation"
          onClick={() => setCatalogPickerOpen(false)}
        >
          <div
            className="kitchen-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Seleccionar colección"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="kitchen-modal-header">
              <h3>Seleccionar colección</h3>
              <p className="kitchen-muted">Elige una colección instalada para elegir al azar.</p>
            </div>
            <div className="kitchen-catalog-picker-list">
              {installedPacksStatus === "loading" ? (
                <p className="kitchen-muted">Cargando colecciones...</p>
              ) : installedPacksStatus === "error" ? (
                <p className="kitchen-muted">{installedPacksError || "No se pudieron cargar tus colecciones"}</p>
              ) : installedPacks.length === 0 ? (
                <p className="kitchen-muted">No tienes colecciones instaladas.</p>
              ) : (
                installedPacks.map((pack) => {
                  const packId = pack.id || pack._id || pack.packId;
                  return (
                    <button
                      key={packId}
                      type="button"
                      className="kitchen-catalog-picker-item"
                      onClick={() => {
                        setCatalogPickerOpen(false);
                        setRandomizeMenuOpen(false);
                        if (randomizeDayContext) {
                          handleRandomAssignCta(randomizeDayContext.day, randomizeDayContext.canEdit, randomizeDayContext.isAssigned, { mode: "catalog", packId });
                          setRandomizeDayContext(null);
                        } else {
                          handleConfirmWeekRandomize("catalog", packId);
                        }
                      }}
                    >
                      <span className="kitchen-catalog-picker-name">{pack.name || pack.title}</span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={() => setCatalogPickerOpen(false)}
              >
                Cancelar
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}
      {moveDialogDay ? (
        <div
          className="kitchen-modal-backdrop"
          role="presentation"
          onClick={closeMoveDialog}
        >
          <div
            className="kitchen-modal kitchen-move-day-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Mover a otro dÃ­a"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="kitchen-modal-header">
              <h3>Mover a otro dÃ­a</h3>
              <p className="kitchen-muted">Se mantendrÃ¡ la misma planificaciÃ³n y solo cambiarÃ¡ el dÃ­a dentro de esta semana visible.</p>
            </div>
            <label className="kitchen-field">
              <span className="kitchen-label">Nuevo dÃ­a</span>
              <select
                className="kitchen-select"
                value={moveTargetByDay[moveDialogDay] || ""}
                onChange={(event) => {
                  setMoveTargetByDay((prev) => ({ ...prev, [moveDialogDay]: event.target.value }));
                }}
                disabled={moveDialogBusy}
              >
                <option value="">Seleccionar dÃ­a</option>
                {visibleDays
                  .filter((item) => item?.date?.slice(0, 10) !== moveDialogDay)
                  .map((item) => (
                    <option key={item.date} value={item.date.slice(0, 10)}>
                      {formatDateLabel(item.date)}
                    </option>
                  ))}
              </select>
            </label>
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={closeMoveDialog}
                disabled={moveDialogBusy}
              >
                Cancelar
              </ActionButton>
              <ActionButton keepLayout variant="primary" loading={moveDialogBusy}
                type="button"
                className="kitchen-button"
                onClick={confirmMoveDialog}
                disabled={moveDialogBusy || !moveTargetByDay[moveDialogDay]}
              >
                {moveDialogBusy ? "Moviendo..." : "Mover"}
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}
      {weekDeleteConfirmOpen ? (
        <div
          className="kitchen-modal-backdrop"
          role="presentation"
          onClick={() => {
            if (weekDeleteBusy) return;
            setWeekDeleteConfirmOpen(false);
          }}
        >
          <div
            ref={deleteDialogRef} tabIndex={-1}
            className="kitchen-modal kitchen-week-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Borrar programación semanal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="kitchen-modal-header">
              <h3>Borrar semana</h3>
              {weekDeleteStatus?.type === "error" && <p className="kitchen-alert error" role="alert">{weekDeleteStatus.message}</p>}
              <p className="kitchen-muted">
                {weekStart < todayDateKey && <strong>También se borrarán los días pasados de esta semana. </strong>}Se restablecerán los platos y la planificación de los días habituales de {selectedMealType === "dinner" ? "cenas" : "comidas"}.
                Si falta un día habitual, se volverá a crear su turno. Los turnos añadidos manualmente fuera de la agenda y la otra franja se conservarán.
              </p>
            </div>
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={() => setWeekDeleteConfirmOpen(false)}
                disabled={weekDeleteBusy}
              >
                Cancelar
              </ActionButton>
              <ActionButton keepLayout variant="destructive" loading={weekDeleteBusy}
                type="button"
                className="kitchen-button kitchen-week-delete-confirm"
                onClick={handleConfirmWeekDelete}
                disabled={weekDeleteBusy}
              >
                {weekDeleteBusy ? "Borrando..." : "Borrar semana"}
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}
      {ingredientChoiceDialog && <IngredientDialog {...ingredientChoiceDialog} canRemember={isOwnerAdmin || user?.globalRole === "diod"}
        save={saveIngredientPolicy} resolve={resolveIngredientChoice} close={closeIngredientChoiceDialog} />}
      {leftoverDay && selectedMealType==="dinner" && <Leftovers week={weekStart} day={leftoverDay}
        close={()=>setLeftoverDay(null)} save={fields=>updateDay(leftoverDay,fields)} />}
      <FocusLayer>{alternativeDay && (
        <DishAlternatives week={weekStart} day={alternativeDay} mealType={selectedMealType}
          leftovers={selectedMealType==="dinner" ? ()=>{setAlternativeDate(null);setPreviewDate(null);setLeftoverDay(alternativeDay);} : null}
          dishes={dishMap} close={() => setAlternativeDate(null)}
          random={() => { const target = alternativeDay; setAlternativeDate(null); void handleRandomAssignCta(target, true, Boolean(target?.mainDishId), { unrestricted: true }); }}
          create={name => { setAlternativeDate(null); openDishModal(alternativeDay.date.slice(0,10), name, { mealType: selectedMealType }); }}
          choose={dish => {
            setAlternativeDate(null);
            setPreviewDate(null);
            void applyMainDishSelection(alternativeDay, dish._id, dish.name, { closeOnSuccess: true });
          }} />
      )}</FocusLayer>
      {swapDialogDay ? (
        <div className="kitchen-modal-backdrop" role="presentation" onClick={closeSwapDialog}>
          <div
            className="kitchen-modal"
            role="dialog"
            aria-modal="true"
            ref={swapRef}
            aria-label="Intercambiar planificación de día"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="kitchen-modal-header">
              <h3>Intercambiar día</h3>
              <p className="kitchen-muted">Intercambia el menú, los comensales y el turno del {formatDateLabel(swapDialogDay)} con otro día.</p>
            </div>
            <div className="kitchen-field">
              <OriginSelect label="Día de destino" placeholder="Seleccionar día" value={swapTargetDate} onChange={setSwapTargetDate} disabled={swapBusy} options={visibleDays.filter(item => item?.date?.slice(0,10) !== swapDialogDay && !pastLocked(item.date.slice(0,10))).map(item => ({value:item.date.slice(0,10),label:formatDateLabel(item.date)}))}/>
            </div>
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={closeSwapDialog}
                disabled={swapBusy}
              >
                Cancelar
              </ActionButton>
              <ActionButton keepLayout variant="primary" loading={swapBusy}
                type="button"
                className="kitchen-button"
                onClick={confirmSwapDay}
                disabled={swapBusy || !swapTargetDate}
              >
                {swapBusy ? "Intercambiando..." : "Intercambiar"}
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}
      {deleteDialogDay ? (
        <div className="kitchen-modal-backdrop" role="presentation">
          <div
            className="kitchen-modal"
            role="dialog"
            aria-modal="true"
            aria-label={isOptionalWeekendDayKey(deleteDialogDay, weekStart) ? "Eliminar dia opcional" : "Eliminar plato de la planificación"}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="kitchen-modal-header">
              <h3>{isOptionalWeekendDayKey(deleteDialogDay, weekStart) ? "Eliminar dia opcional" : "Eliminar plato de la planificación"}</h3>
              <p className="kitchen-muted">
                {isOptionalWeekendDayKey(deleteDialogDay, weekStart)
                  ? "Este día es opcional. Se eliminará de la semana visible y podrás volver a añadirlo desde la cabecera."
                  : "Esta acción quitará el plato del día y lo dejará vacío."}
              </p>
            </div>
            <div className="kitchen-modal-actions">
              <ActionButton keepLayout variant="secondary"
                type="button"
                className="kitchen-button secondary"
                onClick={closeDeleteDialog}
                disabled={deleteBusy}
              >
                Cancelar
              </ActionButton>
              <ActionButton keepLayout variant="destructive" loading={deleteBusy}
                type="button"
                className={`kitchen-button ${isOptionalWeekendDayKey(deleteDialogDay, weekStart) ? "danger" : ""}`}
                onClick={confirmRemoveDayAssignment}
                disabled={deleteBusy}
              >
                {deleteBusy
                  ? "Eliminando..."
                  : isOptionalWeekendDayKey(deleteDialogDay, weekStart)
                    ? "Eliminar dia"
                    : "Eliminar"}
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}
      <DishModal
        isOpen={dishModalOpen}
        onClose={closeDishModal}
        onSaved={handleDishSaved}
        onRecipeSaved={refreshCurrentDishes}
        categories={categories}
        dishCategories={dishCategories}
        onCategoryCreated={handleCategoryCreated}
        initialName={dishModalName}
        initialIsDinner={dishModalMealType === "dinner"}
      />
      {recipeModal ? (
        <RecipeModal
          dish={recipeModal.dish}
          showIngredients={false}
          targetServings={recipeModal.servings}
          contextLabel={recipeModal.contextLabel}
          onClose={() => closeDetail(() => setRecipeModal(null))}
        />
      ) : null}
    </KitchenLayout>
  );
}


function IngredientDialog({dishName, count, canRemember, save, resolve, close}) {
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cancel = () => { if (!busy) close(); };
  const ref = useDialogFocus(true, cancel);
  async function decide(include) {
    if (busy) return;
    if (remember) {
      setBusy(true);
      try { await save(include); }
      catch { setBusy(false); setError("No se pudo guardar la preferencia. Vuelve a intentarlo."); return; }
    }
    resolve(include);
  }
  return <div className="kitchen-modal-backdrop plan-shade" onClick={cancel}>
    <section className="plan-dialog" role="dialog" aria-modal="true" aria-labelledby="add-title" ref={ref} onClick={e=>e.stopPropagation()}>
      <h3 id="add-title">¿Añadir ingredientes a la lista de la compra?</h3>
      <div className="plan-summary"><strong>{dishName}</strong>
        <span>{count == null ? "Decide si quieres añadir los ingredientes de las nuevas cenas." : count === 1 ? "1 ingrediente para la lista de la compra" : count+" ingredientes para la lista de la compra"}</span>
      </div>
      {canRemember && <label><input type="checkbox" checked={remember} disabled={busy} onChange={e=>setRemember(e.target.checked)}/> No volver a mostrar</label>}
      {error && <span role="alert">{error}</span>}
      <footer><button disabled={busy} onClick={cancel}>Cancelar</button>
        <button className="neutral" disabled={busy} onClick={()=>decide(false)}>No, ya los tengo</button>
        <button className="chosen" disabled={busy} onClick={()=>decide(true)}>Sí, añadir</button></footer>
    </section>
  </div>;
}
