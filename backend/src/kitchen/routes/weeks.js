import { setLeftovers, clearSnapshot } from "../leftovers.js";
import { rankDishes } from "../menuChoices.js";
import express from "express";
import mongoose from "mongoose";
import { KitchenDish } from "../models/KitchenDish.js";
import { KitchenUser } from "../models/KitchenUser.js";
import { KitchenWeekPlan } from "../models/KitchenWeekPlan.js";
import { Household } from "../models/Household.js";
import { requireAuth, requireRole } from "../middleware.js";
import { canSuggest, dinersForAssignment, madridDay } from "../mealPlanning.js";
import { formatDateISO, getWeekDate, getWeekStart, isSameDay, parseISODate } from "../utils/dates.js";
import {
  buildScopedFilter,
  getEffectiveHouseholdId,
  handleHouseholdError
} from "../householdScope.js";
import { restoreMissingDiners, createOrGetWeekPlan, ensureWeekPlan, findWeekPlan, resetScheduledMealSlots } from "../weekPlanService.js";
import { rebuildShoppingList } from "../shoppingService.js";
import { CATALOG_SCOPES } from "../utils/catalogScopes.js";
import { buildManualPlanningDishFilter, buildRandomizableMainDishFilter, resolveDishCatalogForHousehold } from "../utils/dishCatalog.js";
import { notifyCookAssignments } from "../assignmentPushService.js";
import { resolveHouseholdCapabilities } from "../capabilityResolver.js";
import { clearRemovedPlanSlot, getScheduledWeekDates, recordRemovedPlanSlot } from "../weeklySchedule.js";

const router = express.Router();

function logKitchenError(context, error, extra = {}) {
  console.error(`[kitchen][weeks] ${context}`, {
    ...extra,
    message: error?.message,
    stack: error?.stack
  });
}

function validateObjectId(value, fieldName) {
  if (value === undefined || value === null || value === "") return null;
  if (!mongoose.isValidObjectId(value)) {
    return `${fieldName} no es un identificador válido.`;
  }
  return null;
}

function normalizeIngredientOverrides(ingredientOverrides = []) {
  return ingredientOverrides.map((item) => ({
    displayName: String(item?.displayName || "").trim(),
    canonicalName: String(item?.canonicalName || "").trim(),
    ...(item?.ingredientId ? { ingredientId: item.ingredientId } : {})
  }));
}

function normalizeBaseIngredientExclusions(values = []) {
  return dedupeIds(
    (Array.isArray(values) ? values : [])
      .map((value) => String(value || "").trim().toLowerCase())
      .filter(Boolean)
  );
}

async function rebuildShoppingListBestEffort({ monday, effectiveHouseholdId, context }) {
  try {
    await rebuildShoppingList(monday, effectiveHouseholdId);
    return null;
  } catch (error) {
    logKitchenError(`${context}:rebuild-shopping-list`, error, {
      weekStart: formatDateISO(monday),
      householdId: String(effectiveHouseholdId)
    });
    return "El plan se guardó, pero no se pudo reconstruir la lista de compra.";
  }
}

function isHouseholdAdmin(user) {
  return user?.globalRole === "diod" || user?.role === "owner" || user?.role === "admin";
}

function isSelfAssignment(req, userId) {
  if (!userId) return false;
  return String(userId) === String(req.kitchenUser?._id);
}

function hasAdministrativePlanChange(req, day, updates) {
  if (isHouseholdAdmin(req.kitchenUser)) return false;

  if (Object.prototype.hasOwnProperty.call(updates, "cookUserId")) {
    const requestedCook = updates.cookUserId || null;
    if (!requestedCook || !isSelfAssignment(req, requestedCook)) {
      return true;
    }
  }

  const clearsMainDish = Object.prototype.hasOwnProperty.call(updates, "mainDishId")
    && !updates.mainDishId
    && Boolean(day.mainDishId);
  const clearsSideDish = Object.prototype.hasOwnProperty.call(updates, "sideDishId")
    && !updates.sideDishId
    && Boolean(day.sideDishId);
  const isCurrentCook = day?.cookUserId && isSelfAssignment(req, day.cookUserId);

  if (clearsMainDish || clearsSideDish) {
    return !isCurrentCook;
  }
  return false;
}

function isActiveMember(member) {
  return member?.active !== false;
}

function normalizeMealType(value) {
  return String(value || "").toLowerCase() === "dinner" ? "dinner" : "lunch";
}

function isDinnerMeal(mealType) {
  return normalizeMealType(mealType) === "dinner";
}

function dayMealType(day) {
  return day?.mealType === "dinner" ? "dinner" : "lunch";
}

function canAutoAssignCook(member, mealType = "lunch") {
  const isPlaceholder = member?.isPlaceholder || member?.type === "placeholder";
  const canCook = isDinnerMeal(mealType)
    ? (typeof member?.dinnerCanCook === "boolean" ? member.dinnerCanCook : !isPlaceholder)
    : (typeof member?.canCook === "boolean" ? member.canCook : !isPlaceholder);
  return isActiveMember(member) && canCook;
}

function dedupeIds(items = []) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const value = String(item || "").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function isDefaultAttendee(member, mealType = "lunch") {
  if (!isActiveMember(member)) return false;
  if (isDinnerMeal(mealType)) return member?.dinnerActive !== false;
  return true;
}

function buildDefaultAttendeeIds(members = [], mealType = "lunch") {
  return dedupeIds(
    members
      .filter((member) => isDefaultAttendee(member, mealType))
      .map((member) => member?._id)
  );
}

function dishCategoryKey(dish) {
  if (!dish?.dishCategoryId) return "";
  return String(dish.dishCategoryId);
}

function resolveDayAttendeeIds(day, defaultAttendeeIds = [], mealType = "lunch") {
  const normalizedMeal = normalizeMealType(mealType);
  const dayType = dayMealType(day);
  if (dayType !== normalizedMeal) {
    return [...defaultAttendeeIds];
  }
  if (Array.isArray(day?.attendeeIds) && day.attendeeIds.length > 0) {
    return dedupeIds(day.attendeeIds);
  }
  if (Array.isArray(day?.attendeeIds) && Number(day?.attendeeCount ?? 0) === 0) return [];
  return [...defaultAttendeeIds];
}

function normalizeExtraGuests(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function getTotalDiners(attendeeIds = [], extraGuests = 0) {
  return dedupeIds(attendeeIds).length + normalizeExtraGuests(extraGuests);
}

function applyAttendeesToDay(day, attendeeIds, extraGuests = day?.extraGuests ?? 0) {
  day.attendeeIds = dedupeIds(attendeeIds);
  day.extraGuests = normalizeExtraGuests(extraGuests);
  day.attendeeCount = getTotalDiners(day.attendeeIds, day.extraGuests);
  day.servings = day.attendeeCount;
}

function getWeekOffset(monday, date) {
  const mondayUtc = Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
  const dateUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((dateUtc - mondayUtc) / 86400000);
}

function isOptionalWeekendDate(monday, date) {
  const offset = getWeekOffset(monday, date);
  return offset === 5 || offset === 6;
}

function createDefaultDaySlot(date, mealType, attendeeIds = []) {
  const isDinner = isDinnerMeal(mealType);
  return {
    date,
    mealType,
    attendeeIds: [...attendeeIds],
    extraGuests: 0,
    attendeeCount: attendeeIds.length,
    cookTiming: isDinner ? "same_day" : "previous_day",
    servings: attendeeIds.length,
    includeMainIngredients: !isDinner,
    includeSideIngredients: !isDinner,
    isLeftovers: false,
    leftoversSourceDate: null,
    leftoversSourceMealType: null,
    leftoversSourceDishId: null,
    leftoversSourceDishName: null,
    ingredientOverrides: [],
    baseIngredientExclusions: []
  };
}

function snapshotAssignment(day) {
  return {
    cookUserId: day?.cookUserId || null,
    mainDishId: day?.mainDishId || null,
    attendeeCount: typeof day?.attendeeCount === "number" ? day.attendeeCount : null,
    attendeeIds: Array.isArray(day?.attendeeIds) ? dedupeIds(day.attendeeIds) : [],
    extraGuests: normalizeExtraGuests(day?.extraGuests),
    servings: day?.servings || null,
    date: day?.date ? new Date(day.date) : null,
    mealType: dayMealType(day),
    leftoversSourceDishName: day?.leftoversSourceDishName || null
  };
}

async function loadHouseholdMembers(effectiveHouseholdId) {
  return KitchenUser.find(buildScopedFilter(effectiveHouseholdId, {}))
    .select("_id active canCook dinnerActive dinnerCanCook isPlaceholder type menuChoices")
    .lean();
}

async function cleanupGhostAttendeesInPlan(plan, members = [], effectiveHouseholdId) {
  if (!plan || !Array.isArray(plan.days)) return { cleaned: false, removedCount: 0 };
  const validMemberIds = new Set(members.map((member) => String(member?._id)).filter(Boolean));
  let removedCount = 0;
  let cleaned = false;
  for (const day of plan.days) {
    if (!Array.isArray(day?.attendeeIds) || day.attendeeIds.length === 0) continue;
    const originalLength = day.attendeeIds.length;
    const nextAttendeeIds = day.attendeeIds.filter((item) => validMemberIds.has(String(item)));
    if (nextAttendeeIds.length === originalLength) continue;
    removedCount += originalLength - nextAttendeeIds.length;
    day.attendeeIds = nextAttendeeIds;
    day.attendeeCount = getTotalDiners(nextAttendeeIds, day.extraGuests);
    day.servings = day.attendeeCount;
    cleaned = true;
  }
  if (cleaned) {
    console.warn("[kitchen][weeks] ghost attendees removed from plan", {
      householdId: String(effectiveHouseholdId),
      weekStart: formatDateISO(plan.weekStart),
      removedCount
    });
    await plan.save();
  }
  return { cleaned, removedCount };
}

async function hydrateLeftoversDishNames(plan, effectiveHouseholdId) {
  if (!plan) return;
  const leftoversDishIds = dedupeIds(
    (plan.days || [])
      .map((day) => day?.leftoversSourceDishId)
      .filter(Boolean)
  );
  if (!leftoversDishIds.length) return;
  const dishes = await resolveDishCatalogForHousehold({
    Model: KitchenDish,
    householdId: effectiveHouseholdId,
    ids: leftoversDishIds
  });
  const nameById = new Map(dishes.map((dish) => [String(dish._id), dish.name]));
  for (const day of plan.days || []) {
    if (!day?.leftoversSourceDishId || day.leftoversSourceDishName) continue;
    day.leftoversSourceDishName = nameById.get(String(day.leftoversSourceDishId)) || null;
  }
}

function findDayByDateAndMeal(plan, date, mealType = "lunch") {
  return (plan?.days || []).find(
    (item) => isSameDay(item.date, date) && dayMealType(item) === normalizeMealType(mealType)
  );
}

function sortPlanDays(plan) {
  if (!Array.isArray(plan?.days)) return;
  plan.days.sort((a, b) => {
    const leftDate = new Date(a?.date || 0).getTime();
    const rightDate = new Date(b?.date || 0).getTime();
    if (leftDate !== rightDate) return leftDate - rightDate;
    const leftMeal = dayMealType(a) === "dinner" ? 1 : 0;
    const rightMeal = dayMealType(b) === "dinner" ? 1 : 0;
    return leftMeal - rightMeal;
  });
}

function pickRandomItem(items = []) {
  if (!items.length) return null;
  const index = Math.floor(Math.random() * items.length);
  return items[index] || null;
}

function normalizeAvoidRepeatsWeeks(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(12, Math.max(1, Math.round(parsed)));
}

async function getRecentWeeksDishIds(effectiveHouseholdId, monday, weeks, mealType = "lunch") {
  const windowStart = new Date(monday);
  windowStart.setUTCDate(windowStart.getUTCDate() - (weeks * 7));

  const recentPlans = await KitchenWeekPlan.find(
    buildScopedFilter(effectiveHouseholdId, {
      weekStart: { $gte: windowStart, $lt: monday }
    })
  )
    .select("days.mainDishId")
    .lean();

  const usedDishIds = new Set();
  for (const plan of recentPlans) {
    const days = Array.isArray(plan?.days) ? plan.days : [];
    for (const day of days) {
      if (dayMealType(day) !== normalizeMealType(mealType)) continue;
      if (day?.mainDishId) usedDishIds.add(String(day.mainDishId));
    }
  }
  return usedDishIds;
}

router.get("/:weekStart", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha de semana inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const plan = await findWeekPlan(monday, effectiveHouseholdId);
    if (plan) {
      const members = await loadHouseholdMembers(effectiveHouseholdId);
      await cleanupGhostAttendeesInPlan(plan, members, effectiveHouseholdId);
      await restoreMissingDiners(plan, effectiveHouseholdId);
      for (const day of plan.days || []) {
        const mealType = dayMealType(day);
        const defaultAttendeeIds = buildDefaultAttendeeIds(members, mealType);
        const attendeeIds = resolveDayAttendeeIds(day, defaultAttendeeIds, mealType);
        applyAttendeesToDay(day, attendeeIds);
      }
      await hydrateLeftoversDishNames(plan, effectiveHouseholdId);
    }

    res.json({
      ok: true,
      weekStart: formatDateISO(monday),
      plan
    });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo cargar el plan semanal." });
  }
});

router.post("/:weekStart/weekend", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) {
      return res.status(400).json({ ok: false, error: "Fecha de semana invalida." });
    }

    const mealType = normalizeMealType(req.body?.mealType || req.query?.mealType || "lunch");
    const requestedDays = Array.isArray(req.body?.days) ? req.body.days : [];
    const normalizedDays = Array.from(new Set(
      requestedDays
        .map((value) => String(value || "").trim().toLowerCase())
        .filter((value) => value === "saturday" || value === "sunday")
    ));

    if (!normalizedDays.length) {
      return res.status(400).json({ ok: false, error: "Debes indicar sabado, domingo o ambos." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const members = await loadHouseholdMembers(effectiveHouseholdId);
    const household = req.body?.scope === "week"
      ? await Household.findById(effectiveHouseholdId).select("dinnersEnabled dinnersIncludeInShopping").lean()
      : null;
    const mealTypes = household ? (household.dinnersEnabled ? ["lunch", "dinner"] : ["lunch"]) : [mealType];
    const createdDates = [];

    for (const targetMealType of mealTypes) {
      const defaultAttendeeIds = buildDefaultAttendeeIds(members, targetMealType);
      const isDinner = isDinnerMeal(targetMealType);
      for (const dayName of normalizedDays) {
        const offset = dayName === "sunday" ? 6 : 5;
        const targetDate = getWeekDate(monday, offset);
        if (findDayByDateAndMeal(plan, targetDate, targetMealType)) continue;

        clearRemovedPlanSlot(plan, targetDate, targetMealType);

        plan.days.push({
          date: targetDate,
          mealType: targetMealType,
          attendeeIds: [...defaultAttendeeIds],
          extraGuests: 0,
          attendeeCount: defaultAttendeeIds.length,
          cookTiming: isDinner ? "same_day" : "previous_day",
          servings: defaultAttendeeIds.length,
          includeMainIngredients: !isDinner || Boolean(household?.dinnersIncludeInShopping),
          includeSideIngredients: !isDinner || Boolean(household?.dinnersIncludeInShopping),
          ingredientOverrides: []
        });
        if (!createdDates.includes(formatDateISO(targetDate))) createdDates.push(formatDateISO(targetDate));
      }
    }

    if (createdDates.length) {
      sortPlanDays(plan);
      await plan.save();
    }

    await hydrateLeftoversDishNames(plan, effectiveHouseholdId);
    return res.json({
      ok: true,
      plan,
      createdDates
    });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("add-weekend", error, {
      weekStart: req.params.weekStart,
      userId: String(req.kitchenUser?._id || "")
    });
    return res.status(500).json({ ok: false, error: "No se pudo anadir el fin de semana." });
  }
});

router.delete("/:weekStart/weekend", requireAuth, async (req, res) => {
  try {
    if (!isHouseholdAdmin(req.kitchenUser)) {
      return res.status(403).json({ ok: false, error: "Solo owner/admin puede quitar el fin de semana." });
    }
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    for (const offset of [5, 6]) {
      for (const mealType of ["lunch", "dinner"]) recordRemovedPlanSlot(plan, getWeekDate(monday, offset), mealType);
    }
    plan.days = plan.days.filter(day => !isOptionalWeekendDate(monday, day.date));
    await plan.save();
    const warning = await rebuildShoppingListBestEffort({ monday, effectiveHouseholdId, context: "remove-weekend" });
    return res.json({ ok: true, plan, ...(warning ? { warning } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo quitar el fin de semana." });
  }
});

router.post("/:weekStart/reset", requireAuth, async (req, res) => {
  try {
    if (!isHouseholdAdmin(req.kitchenUser)) {
      return res.status(403).json({ ok: false, error: "Solo owner/admin puede borrar una semana completa." });
    }

    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) {
      return res.status(400).json({ ok: false, error: "Fecha invalida." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const mealType = normalizeMealType(req.body?.mealType || req.query?.mealType || "lunch");
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const undoSnapshot = {
      weekStart: formatDateISO(plan.weekStart),
      days: (plan.days || []).map((day) => day.toObject ? day.toObject() : { ...day }),
      removedSlots: (plan.removedSlots || []).map((slot) => slot.toObject ? slot.toObject() : { ...slot })
    };
    const members = await loadHouseholdMembers(effectiveHouseholdId);
    const defaultAttendeeIds = buildDefaultAttendeeIds(members, mealType);
    const household = await Household.findById(effectiveHouseholdId)
      .select("weeklySchedule dinnersIncludeInShopping")
      .lean();
    const scheduleField = mealType === "dinner" ? "dinnerDays" : "lunchDays";
    const scheduledDates = getScheduledWeekDates(monday, household?.weeklySchedule?.[scheduleField]);

    // Reset dishes/planning on scheduled slots and create any missing slots.
    // Existing manual slots outside the agenda and the other meal are retained.
    resetScheduledMealSlots(plan, mealType, scheduledDates, defaultAttendeeIds, {
      dinnerIncludeInShopping: Boolean(household?.dinnersIncludeInShopping)
    });
    sortPlanDays(plan);
    await plan.save();
    await hydrateLeftoversDishNames(plan, effectiveHouseholdId);
    const warning = await rebuildShoppingListBestEffort({
      monday,
      effectiveHouseholdId,
      context: "reset-week"
    });

    return res.json({ ok: true, plan, undoSnapshot, undoVersion: plan.__v, ...(warning ? { warning } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("reset-week", error, {
      weekStart: req.params.weekStart,
      userId: String(req.kitchenUser?._id || "")
    });
    return res.status(500).json({ ok: false, error: "No se pudo borrar la semana." });
  }
});

router.post("/:weekStart/reset/undo", requireAuth, async (req, res) => {
  try {
    if (!isHouseholdAdmin(req.kitchenUser)) {
      return res.status(403).json({ ok: false, error: "Solo owner/admin puede restaurar una semana." });
    }
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const snapshot = req.body?.snapshot;
    const expectedVersion = Number(req.body?.expectedVersion);
    if (!snapshot || snapshot.weekStart !== formatDateISO(monday) || !Array.isArray(snapshot.days) || !Number.isInteger(expectedVersion)) {
      return res.status(400).json({ ok: false, error: "No se pudo validar la restauración de la semana." });
    }
    const plan = await KitchenWeekPlan.findOne(buildScopedFilter(effectiveHouseholdId, { weekStart: monday }));
    if (!plan) return res.status(404).json({ ok: false, error: "No encontramos la semana que quieres restaurar." });
    if (plan.__v !== expectedVersion) {
      return res.status(409).json({ ok: false, error: "La semana ha cambiado desde que la borraste. Recarga para ver los cambios actuales." });
    }
    plan.days = snapshot.days;
    plan.removedSlots = Array.isArray(snapshot.removedSlots) ? snapshot.removedSlots : [];
    sortPlanDays(plan);
    await plan.save();
    await hydrateLeftoversDishNames(plan, effectiveHouseholdId);
    const warning = await rebuildShoppingListBestEffort({ monday, effectiveHouseholdId, context: "undo-reset-week" });
    return res.json({ ok: true, plan, ...(warning ? { warning } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("undo-reset-week", error, { weekStart: req.params.weekStart, userId: String(req.kitchenUser?._id || "") });
    return res.status(500).json({ ok: false, error: "No se pudo restaurar la semana." });
  }
});

router.put("/:weekStart/day/:date", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    const date = parseISODate(req.params.date);
    if (!weekStart || !date) return res.status(400).json({ ok: false, error: "Fecha invalida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const mealType = normalizeMealType(req.query?.mealType || req.body?.mealType || "lunch");

    let householdDinnersIncludeInShopping = false;
    const preference = isDinnerMeal(mealType)
      ? await Household.findById(effectiveHouseholdId)
        .select("subscriptionPlan planSource betaPro dinnersIncludeInShopping ingredientPolicy").lean()
      : null;
    if (isDinnerMeal(mealType)) {
      const household = preference;
      const access = await resolveHouseholdCapabilities(household);
      if (!access.functional.dinners) {
        return res.status(403).json({
          ok: false,
          error: "La planificación de cenas requiere un plan Pro o Premium.",
          code: "DINNER_FEATURE_NOT_AVAILABLE"
        });
      }
      householdDinnersIncludeInShopping = Boolean(household?.dinnersIncludeInShopping);
    }

    const day = findDayByDateAndMeal(plan, date, mealType);
    if (!day) return res.status(404).json({ ok: false, error: "Dia fuera de la semana." });

    const {
      cookUserId,
      cookTiming,
      mainDishId,
      sideDishId,
      ingredientOverrides,
      attendeeIds,
      extraGuests,
      baseIngredientExclusions,
      includeMainIngredients,
      includeSideIngredients,
      isLeftovers,
      leftoversSourceDate,
      leftoversSourceMealType,
      leftoversSourceDishId,
      removeDay
    } = req.body;

    const invalidIdMessage =
      validateObjectId(cookUserId, "cookUserId")
      || validateObjectId(mainDishId, "mainDishId")
      || validateObjectId(sideDishId, "sideDishId")
      || validateObjectId(leftoversSourceDishId, "leftoversSourceDishId");
    if (invalidIdMessage) {
      return res.status(400).json({ ok: false, error: invalidIdMessage });
    }

    if (Array.isArray(ingredientOverrides)) {
      const invalidOverride = ingredientOverrides.find((item) =>
        item?.ingredientId && !mongoose.isValidObjectId(item.ingredientId)
      );
      if (invalidOverride) {
        return res.status(400).json({ ok: false, error: "Algun ingredientId de extras no es valido." });
      }
    }
    if (attendeeIds !== undefined && !Array.isArray(attendeeIds)) {
      return res.status(400).json({ ok: false, error: "attendeeIds debe ser una lista." });
    }
    if (Array.isArray(attendeeIds)) {
      const invalidAttendeeId = attendeeIds.find((item) => !mongoose.isValidObjectId(item));
      if (invalidAttendeeId) {
        return res.status(400).json({ ok: false, error: "Algun attendeeId no es valido." });
      }
    }
    if (extraGuests !== undefined) {
      const parsedExtraGuests = Number(extraGuests);
      if (!Number.isFinite(parsedExtraGuests) || parsedExtraGuests < 0) {
        return res.status(400).json({ ok: false, error: "extraGuests debe ser un numero positivo." });
      }
    }
    if (baseIngredientExclusions !== undefined && !Array.isArray(baseIngredientExclusions)) {
      return res.status(400).json({ ok: false, error: "baseIngredientExclusions debe ser una lista." });
    }

    if (hasAdministrativePlanChange(req, day, req.body || {})) {
      return res.status(403).json({
        ok: false,
        error: "Solo owner/admin puede reasignar a otros usuarios o quitar platos del dia."
      });
    }

    if (cookUserId) {
      const assignedUser = await KitchenUser.findOne(
        buildScopedFilter(effectiveHouseholdId, { _id: cookUserId })
      ).select("_id");
      if (!assignedUser) {
        return res.status(400).json({ ok: false, error: "La persona asignada no pertenece a este hogar." });
      }
    }

    if (mainDishId) {
      const [mainDish] = await resolveDishCatalogForHousehold({
        Model: KitchenDish,
        householdId: effectiveHouseholdId,
        ids: [mainDishId],
        filter: buildManualPlanningDishFilter({ isDinner: isDinnerMeal(mealType) })
      });
      if (!mainDish) {
        return res.status(400).json({ ok: false, error: "El plato principal no pertenece a este hogar." });
      }
    }


    const members = await loadHouseholdMembers(effectiveHouseholdId);
    const validMemberIdSet = new Set(dedupeIds(members.map((member) => member._id)));
    const defaultAttendeeIds = buildDefaultAttendeeIds(members, mealType);
    const previousAssignment = snapshotAssignment(day);
    const shouldRemoveOptionalDay = Boolean(removeDay) && isOptionalWeekendDate(monday, date);
    const nextAttendeeIds = Array.isArray(attendeeIds)
      ? dedupeIds(attendeeIds)
      : resolveDayAttendeeIds(day, defaultAttendeeIds, mealType);
    if (nextAttendeeIds.some((id) => !validMemberIdSet.has(id))) {
      return res.status(400).json({ ok: false, error: "Algun comensal no pertenece a este hogar." });
    }

    if (shouldRemoveOptionalDay) {
      recordRemovedPlanSlot(plan, date, mealType);
      plan.days = (plan.days || []).filter(
        (entry) => !(isSameDay(entry.date, date) && dayMealType(entry) === mealType)
      );
      sortPlanDays(plan);
      await plan.save();
      await hydrateLeftoversDishNames(plan, effectiveHouseholdId);
      const warning = await rebuildShoppingListBestEffort({
        monday,
        effectiveHouseholdId,
        context: "remove-optional-day"
      });
      return res.json({ ok: true, plan, ...(warning ? { warning } : {}) });
    }

    const changingLeftovers = isDinnerMeal(mealType) && (isLeftovers === true || (day.isLeftovers && !mainDishId));
    if (changingLeftovers && day.cookUserId && !isHouseholdAdmin(req.kitchenUser) && !isSelfAssignment(req,day.cookUserId)) {
      return res.status(403).json({error:"No puedes modificar esta cena."});
    }
    if (cookUserId !== undefined) day.cookUserId = cookUserId || null;
    if (cookUserId === undefined && mainDishId && !day.cookUserId) {
      day.cookUserId = req.kitchenUser._id;
    }
    if (cookTiming) day.cookTiming = cookTiming === "same_day" ? "same_day" : "previous_day";
    if (day.isLeftovers && isLeftovers === false && mainDishId === undefined) day.mainDishId = null;
    if (mainDishId !== undefined) day.mainDishId = mainDishId || null;
    if (sideDishId !== undefined) day.sideDishId = sideDishId || null;
    if (typeof includeMainIngredients === "boolean") {
      day.includeMainIngredients = includeMainIngredients;
    }
    if (typeof includeSideIngredients === "boolean") {
      day.includeSideIngredients = includeSideIngredients;
    }
    if (mainDishId) {
      day.isLeftovers = false;
      day.leftoversSourceDate = null;
      day.leftoversSourceMealType = null;
      day.leftoversSourceDishId = null;
      day.leftoversSourceDishName = null;
      if (!req.body?.expectedPlanUpdate) {
        // Lunches always contribute ingredients. The household preference only affects dinners.
        day.includeMainIngredients = !isDinnerMeal(mealType) || householdDinnersIncludeInShopping
          || (preference?.ingredientPolicy !== "never" && includeMainIngredients === true);
      }
    }
    if (sideDishId && isDinnerMeal(mealType) && typeof includeSideIngredients !== "boolean") {
      day.includeSideIngredients = householdDinnersIncludeInShopping;
    }
    if (typeof isLeftovers === "boolean" && isDinnerMeal(mealType)) {
      day.isLeftovers = isLeftovers;
    }
    if (!isDinnerMeal(mealType)) {
      day.isLeftovers = false;
      day.leftoversSourceDate = null;
      day.leftoversSourceMealType = null;
      day.leftoversSourceDishId = null;
      day.leftoversSourceDishName = null;
    } else if (day.isLeftovers) {
      if (isLeftovers === true && !setLeftovers(day, req.body)) {
        return res.status(400).json({error:"Revisa los platos seleccionados para la cena."});
      }
    } else if (Object.prototype.hasOwnProperty.call(req.body || {}, "isLeftovers")) {
      day.leftoversSourceDate = null;
      day.leftoversSourceMealType = null;
      day.leftoversSourceDishId = null;
      day.leftoversSourceDishName = null;
    }
    if (!day.isLeftovers && (isLeftovers === false || mainDishId)) clearSnapshot(day);
    if (!day.isLeftovers && Array.isArray(ingredientOverrides)) day.ingredientOverrides = normalizeIngredientOverrides(ingredientOverrides);
    if (!day.isLeftovers && Array.isArray(baseIngredientExclusions)) {
      day.baseIngredientExclusions = normalizeBaseIngredientExclusions(baseIngredientExclusions);
    }
    const nextExtraGuests = extraGuests !== undefined ? normalizeExtraGuests(extraGuests) : normalizeExtraGuests(day.extraGuests);
    if (attendeeIds !== undefined || extraGuests !== undefined) day.attendanceEdited = true;
    const diners = mainDishId || sideDishId
      ? dinersForAssignment({ attendanceEdited: day.attendanceEdited, extraGuests: nextExtraGuests }, nextAttendeeIds, defaultAttendeeIds)
      : nextAttendeeIds;
    if ((day.mainDishId || day.sideDishId) && !day.isLeftovers && !diners.length && !nextExtraGuests &&
        (mainDishId || sideDishId || attendeeIds !== undefined || extraGuests !== undefined)) {
      return res.status(400).json({ ok: false, error: "Elige al menos un comensal para este plato." });
    }
    applyAttendeesToDay(day, diners, nextExtraGuests);
    if (req.body.expectedPlanUpdate !== undefined) {
      if (plan.updatedAt?.toISOString() !== req.body.expectedPlanUpdate) {
        return res.status(409).json({ ok: false, error: "El menú ha cambiado. Actualiza la semana antes de deshacer." });
      }
      plan.$where = { updatedAt: plan.updatedAt };
    }

    const affectsShopping = !changingLeftovers && plan.isModified("days") && plan.modifiedPaths({ includeChildren: true })
      .some(path => /\.(mainDishId|sideDishId|servings|includeMainIngredients|includeSideIngredients|isLeftovers|leftoversSource\w+|ingredientOverrides|baseIngredientExclusions)(\.|$)/.test(path));
    await plan.save();
    if (String(previousAssignment.cookUserId || "") !== String(day.cookUserId || "")) await notifyCookAssignments({
      effectiveHouseholdId,
      context: "update-day",
      assignments: [
        {
          previousCookUserId: previousAssignment.cookUserId,
          day
        }
      ]
    });
    await hydrateLeftoversDishNames(plan, effectiveHouseholdId);
    const warning = affectsShopping ? await rebuildShoppingListBestEffort({
      monday, effectiveHouseholdId, context: "update-day"
    }) : null;
    return res.json({ ok: true, plan, ...(warning ? { warning } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("update-day", error, {
      weekStart: req.params.weekStart,
      date: req.params.date,
      userId: String(req.kitchenUser?._id || "")
    });
    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({ ok: false, error: "Datos invalidos al actualizar el dia del plan." });
    }
    return res.status(500).json({ ok: false, error: "No se pudo actualizar el dia del plan." });
  }
});

router.post("/:weekStart/day/:date/random-main", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    const date = parseISODate(req.params.date);
    if (!weekStart || !date) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const mealType = normalizeMealType(req.query?.mealType || req.body?.mealType || "lunch");
    const day = findDayByDateAndMeal(plan, date, mealType);
    if (!day) return res.status(404).json({ ok: false, error: "Día fuera de la semana." });

    const isAdmin = isHouseholdAdmin(req.kitchenUser);
    const isSelf = day.cookUserId && String(day.cookUserId) === String(req.kitchenUser?._id);
    if (day.cookUserId && !isAdmin && !isSelf) {
      return res.status(403).json({
        ok: false,
        error: "Solo owner/admin puede reasignar a otros usuarios o quitar platos del día."
      });
    }

    const previouslyAssignedDishIds = plan.days
      .filter((entry) => dayMealType(entry) === mealType && !isSameDay(entry.date, date))
      .map((entry) => entry?.mainDishId)
      .filter(Boolean)
      .map((dishId) => String(dishId));
    const usedMainDishIds = new Set(previouslyAssignedDishIds);

    const allEligibleRaw = await resolveDishCatalogForHousehold({
      Model: KitchenDish,
      householdId: effectiveHouseholdId,
      filter: req.body?.unrestricted === true
        ? buildManualPlanningDishFilter({ isDinner: isDinnerMeal(mealType) })
        : buildRandomizableMainDishFilter({ isDinner: isDinnerMeal(mealType) })
    });
    const household = await Household.findById(effectiveHouseholdId)
      .select("avoidRepeatsEnabled avoidRepeatsWeeks randomizationUseDietFilter randomizationDefaultDietPackIds subscriptionPlan planSource betaPro")
      .lean();
    const householdAccess = await resolveHouseholdCapabilities(household);
    if (!householdAccess.functional.singleDayRandomization || (isDinnerMeal(mealType) && !householdAccess.functional.dinners))
      return res.status(403).json({ error: "Esta sugerencia no está incluida en el plan del hogar." });
    if (req.body?.unrestricted === true) {
      if (!allEligibleRaw.length) return res.json({ ok: true, dish: null, reason: "no_dishes" });
      return res.json({ ok: true, dish: allEligibleRaw[Math.floor(Math.random() * allEligibleRaw.length)], reason: null });
    }
    const [dayMembers, dayHome] = await Promise.all([
      loadHouseholdMembers(effectiveHouseholdId), Household.findById(effectiveHouseholdId).select("menuChoices favoriteDishIds").lean()
    ]);
    const attendees = new Set(dinersForAssignment(day, day.attendeeIds || [], buildDefaultAttendeeIds(dayMembers, mealType)).map(String));
    const profiles = [dayHome?.menuChoices, ...dayMembers.filter(m => attendees.has(String(m._id))).map(m => m.menuChoices)];
    const ranking = rankDishes(allEligibleRaw, profiles, {...req.body,favorites:dayHome?.favoriteDishIds}, String(req.body?.suggestionSeed || formatDateISO(date)));
    const allEligible = ranking.map(r => r.dish);
    const scores = new Map(ranking.map(row => [row.dish, row.score]));
    const choose = group => pickRandomItem(group.filter(d => scores.get(d) === scores.get(group[0])));
    if (allEligibleRaw.length && !allEligible.length)
      return res.status(422).json({ error:"No hay platos que cumplan las preferencias y los filtros seleccionados." });
    if (!allEligible.length) {
      const allVisible = await resolveDishCatalogForHousehold({
        Model: KitchenDish,
        householdId: effectiveHouseholdId,
        filter: buildRandomizableMainDishFilter({ isDinner: isDinnerMeal(mealType) })
      });
      const allVisibleCount = allVisible.length;
      if (allVisibleCount > 0) {
        return res.json({ ok: true, dish: null, reason: "only_special" });
      }
      return res.json({ ok: true, dish: null, reason: "no_dishes" });
    }

    const avoidRepeatsEnabled = Boolean(household?.avoidRepeatsEnabled);
    const avoidRepeatsWeeks = normalizeAvoidRepeatsWeeks(household?.avoidRepeatsWeeks);
    const recentDishIds = avoidRepeatsEnabled
      ? await getRecentWeeksDishIds(effectiveHouseholdId, monday, avoidRepeatsWeeks, mealType)
      : new Set();

    // Apply diet filter for single-day randomization
    const singleDayDietEnabled = householdAccess.functional.dietRandomization
      && Boolean(household?.randomizationUseDietFilter);
    const singleDayDietPackIds = singleDayDietEnabled
      ? (Array.isArray(household?.randomizationDefaultDietPackIds) ? household.randomizationDefaultDietPackIds.map(String) : [])
      : [];
    let effectiveEligible = allEligible;
    if (singleDayDietEnabled && singleDayDietPackIds.length > 0) {
      const dietEligible = allEligible.filter(
        (d) => d.sourcePackId && singleDayDietPackIds.includes(String(d.sourcePackId))
      );
      if (dietEligible.length === 0) {
        return res.json({ ok: true, dish: null, reason: "diet_filter_no_candidates" });
      }
      effectiveEligible = dietEligible;
    }

    const previouslyAssignedDishes = previouslyAssignedDishIds.length
      ? await resolveDishCatalogForHousehold({
          Model: KitchenDish,
          householdId: effectiveHouseholdId,
          ids: previouslyAssignedDishIds
        })
      : [];
    const usedCategoryIds = new Set(
      previouslyAssignedDishes
        .map((dish) => dishCategoryKey(dish))
        .filter(Boolean)
    );

    // “Probar otra” must also exclude the visible household version of today's dish.
    if (day.mainDishId) usedMainDishIds.add(String(day.mainDishId));
    const candidatesNoDishRepeat = effectiveEligible.filter(dish =>
      !usedMainDishIds.has(String(dish._id)) &&
      !(dish.masterId && usedMainDishIds.has(String(dish.masterId))));
    const candidatesNoDishAndCategoryAndRecent = candidatesNoDishRepeat.filter((dish) => {
      const categoryId = dishCategoryKey(dish);
      if (categoryId && usedCategoryIds.has(categoryId)) return false;
      return !recentDishIds.has(String(dish._id));
    });
    const candidatesNoDishAndCategory = candidatesNoDishRepeat.filter((dish) => {
      const categoryId = dishCategoryKey(dish);
      return !categoryId || !usedCategoryIds.has(categoryId);
    });
    const candidatesNoDishAndRecent = candidatesNoDishRepeat.filter((dish) => !recentDishIds.has(String(dish._id)));

    if (req.body?.alternatives === true) {
      // Only return IDs. The client already has the household's visible recipes.
      const ids = [...new Set([
        ...candidatesNoDishAndCategoryAndRecent, ...candidatesNoDishAndCategory,
        ...candidatesNoDishAndRecent, ...candidatesNoDishRepeat
      ].map(dish => String(dish._id)))];
      return res.json({ ok: true, ids });
    }

    if (candidatesNoDishAndCategoryAndRecent.length) {
      const dish = choose(candidatesNoDishAndCategoryAndRecent);
      return res.json({
        ok: true,
        dish,
        reason: null
      });
    }

    if (candidatesNoDishAndCategory.length) {
      const dish = choose(candidatesNoDishAndCategory);
      return res.json({
        ok: true,
        dish,
        reason: avoidRepeatsEnabled ? "avoid_repeats_relaxed" : null
      });
    }

    if (candidatesNoDishAndRecent.length) {
      const dish = choose(candidatesNoDishAndRecent);
      return res.json({
        ok: true,
        dish,
        reason: "category_relaxed"
      });
    }

    if (candidatesNoDishRepeat.length) {
      const dish = choose(candidatesNoDishRepeat);
      return res.json({
        ok: true,
        dish,
        reason: avoidRepeatsEnabled ? "avoid_repeats_relaxed" : "category_relaxed"
      });
    }

    if (!candidatesNoDishRepeat.length) {
      return res.json({ ok: true, dish: null, reason: "all_used" });
    }
    return res.json({ ok: true, dish: null, reason: "no_dishes" });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("random-main", error, {
      weekStart: req.params.weekStart,
      date: req.params.date,
      userId: String(req.kitchenUser?._id || "")
    });
    return res.status(500).json({ ok: false, error: "No se pudo seleccionar un plato aleatorio." });
  }
});

router.post("/:weekStart/randomize", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const householdForAccess = await Household.findById(effectiveHouseholdId)
      .select("_id subscriptionPlan planSource betaPro")
      .lean();
    if (!householdForAccess) {
      return res.status(404).json({ ok: false, error: "No encontramos el hogar." });
    }
    const householdAccess = await resolveHouseholdCapabilities(householdForAccess);
    if (!householdAccess.functional.fullWeekRandomization) {
      return res.status(403).json({
        ok: false,
        code: "WEEK_RANDOMIZATION_NOT_AVAILABLE",
        message: "Full week randomization is available only for Pro and Premium households."
      });
    }
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const both = req.body?.both === true;
    const overwriteAll = Boolean(req.body?.overwriteAll);
    const mealType = normalizeMealType(req.query?.mealType || req.body?.mealType || "lunch");

    if ((both || isDinnerMeal(mealType)) && !householdAccess.functional.dinners)
      return res.status(403).json({ error: "Las cenas no están incluidas en el plan del hogar." });
    const today = madridDay();
    const targetDays = plan.days.filter(day =>
      (both || dayMealType(day) === mealType) && canSuggest(day, today, overwriteAll));

    if (!targetDays.length) {
      return res.json({
        ok: true,
        plan,
        assignedCount: 0,
        targetCount: 0,
        insufficient: false
      });
    }

    const alreadyAssignedDishIds = plan.days
      .filter((day) => (both || dayMealType(day) === mealType) && !targetDays.includes(day))
      .map((day) => day?.mainDishId)
      .filter(Boolean)
      .map((dishId) => String(dishId));
    const usedInCurrentWeek = new Set(alreadyAssignedDishIds);

    const candidatesRaw = await resolveDishCatalogForHousehold({
      Model: KitchenDish,
      householdId: effectiveHouseholdId,
      filter: buildRandomizableMainDishFilter({ isDinner: isDinnerMeal(mealType) })
    });
    const candidatesAll = both ? candidatesRaw.concat(await resolveDishCatalogForHousehold({
      Model: KitchenDish, householdId: effectiveHouseholdId,
      filter: buildRandomizableMainDishFilter({ isDinner: !isDinnerMeal(mealType) })
    })) : candidatesRaw;

    if (!candidatesAll.length) {
      const allVisible = await resolveDishCatalogForHousehold({
        Model: KitchenDish,
        householdId: effectiveHouseholdId,
        filter: buildRandomizableMainDishFilter({ isDinner: isDinnerMeal(mealType) })
      });
      const allVisibleCount = allVisible.length;
      if (allVisibleCount > 0) {
        return res.json({
          ok: true,
          plan,
          assignedCount: 0,
          targetCount: targetDays.length,
          insufficient: true,
          warnings: ["No hay platos disponibles para randomizar (los platos especiales están excluidos)."],
          warningCodes: ["only_special_excluded"]
        });
      }
      return res.json({
        ok: true,
        plan,
        assignedCount: 0,
        targetCount: targetDays.length,
        insufficient: true,
        warnings: ["No hay platos disponibles en este household para randomizar la semana."],
        warningCodes: ["no_dishes"]
      });
    }

    const household = await Household.findById(effectiveHouseholdId)
      .select("avoidRepeatsEnabled avoidRepeatsWeeks randomizationUseDietFilter randomizationDefaultDietPackIds ingredientPolicy dinnersIncludeInShopping")
      .lean();
    const avoidRepeatsEnabled = Boolean(household?.avoidRepeatsEnabled);
    const dinnerIncludeInShopping = Boolean(household?.dinnersIncludeInShopping);
    const avoidRepeatsWeeks = normalizeAvoidRepeatsWeeks(household?.avoidRepeatsWeeks);
    const recentDishIds = avoidRepeatsEnabled
      ? await getRecentWeeksDishIds(effectiveHouseholdId, monday, avoidRepeatsWeeks, mealType)
      : new Set();

    // Apply diet filter if Pro/Premium and preference is enabled
    const householdDietEnabled = householdAccess.functional.dietRandomization
      && Boolean(household?.randomizationUseDietFilter);
    const householdDietPackIds = householdDietEnabled
      ? (Array.isArray(household?.randomizationDefaultDietPackIds) ? household.randomizationDefaultDietPackIds.map(String) : [])
      : [];
    let candidates = candidatesAll;
    if (householdDietEnabled && householdDietPackIds.length > 0) {
      const dietCandidates = candidatesAll.filter(
        (d) => d.sourcePackId && householdDietPackIds.includes(String(d.sourcePackId))
      );
      if (dietCandidates.length === 0) {
        return res.json({
          ok: true,
          plan,
          assignedCount: 0,
          targetCount: targetDays.length,
          insufficient: true,
          warnings: ["No hay platos disponibles para las dietas seleccionadas con las reglas actuales."],
          warningCodes: ["diet_filter_no_candidates"]
        });
      }
      candidates = dietCandidates;
    }

    if (both && avoidRepeatsEnabled) {
      const other = await getRecentWeeksDishIds(effectiveHouseholdId, monday, avoidRepeatsWeeks, isDinnerMeal(mealType) ? "lunch" : "dinner");
      for (const id of other) recentDishIds.add(id);
    }
    const settings = await Household.findById(effectiveHouseholdId).select("menuChoices favoriteDishIds").lean();
    const explanations = [];
    const seed = String(req.body?.seed || formatDateISO(monday)).slice(0, 80);
    const candidateById = new Map(candidates.map((dish) => [String(dish._id), dish]));

    const alreadyAssignedDishes = alreadyAssignedDishIds.length
      ? await resolveDishCatalogForHousehold({
          Model: KitchenDish,
          householdId: effectiveHouseholdId,
          ids: alreadyAssignedDishIds
        })
      : [];
    const usedCategoryIds = new Set(
      alreadyAssignedDishes
        .map((dish) => dishCategoryKey(dish))
        .filter(Boolean)
    );

    let missingDiners = false;
    const randomizedDays = [...targetDays].sort((a,b) => a.date-b.date || dayMealType(b).localeCompare(dayMealType(a)));
    const previousAssignments = new Map(
      randomizedDays.map((day) => [formatDateISO(day.date) + dayMealType(day), snapshotAssignment(day)])
    );
    let assignedCount = 0;
    let relaxedCrossWeekRule = false;
    let relaxedCategoryRule = false;
    let relaxedSameWeekRule = false;
    const members = await loadHouseholdMembers(effectiveHouseholdId);
    const assigned = [];
    for (const day of randomizedDays) {
      const currentMeal = dayMealType(day);
      const defaults = buildDefaultAttendeeIds(members, currentMeal);
      const diners = dinersForAssignment(day, resolveDayAttendeeIds(day, defaults, currentMeal), defaults);
      if (!diners.length && !day.extraGuests) { missingDiners = true; continue; }
      const profiles = [settings?.menuChoices, ...members.filter(m => diners.map(String).includes(String(m._id))).map(m => m.menuChoices)];
      const ranked = rankDishes(candidates.filter(d => Boolean(d.isDinner) === isDinnerMeal(currentMeal)), profiles,
        {...req.body,favorites:settings?.favoriteDishIds}, seed + formatDateISO(day.date) + currentMeal);
      if (!ranked.length) {
        return res.status(422).json({ error: `No hay platos compatibles para la ${currentMeal === "dinner" ? "cena" : "comida"} del ${formatDateISO(day.date)}. Revisa las preferencias y el catálogo. No se ha modificado la semana.` });
      }
      const baseEligible = ranked.map(r => r.dish).filter(dish => !usedInCurrentWeek.has(String(dish._id)));
      const groupA = baseEligible.filter((dish) => {
        const categoryId = dishCategoryKey(dish);
        if (categoryId && usedCategoryIds.has(categoryId)) return false;
        return !recentDishIds.has(String(dish._id));
      });
      const groupB = baseEligible.filter((dish) => {
        const categoryId = dishCategoryKey(dish);
        return !categoryId || !usedCategoryIds.has(categoryId);
      });
      const groupC = baseEligible.filter((dish) => !recentDishIds.has(String(dish._id)));

      let pickedDishId = null;
      if (groupA.length) {
        pickedDishId = String(groupA[0]?._id || "");
      } else if (groupB.length) {
        pickedDishId = String(groupB[0]?._id || "");
        if (avoidRepeatsEnabled) relaxedCrossWeekRule = true;
      } else if (groupC.length) {
        pickedDishId = String(groupC[0]?._id || "");
        relaxedCategoryRule = true;
      } else if (baseEligible.length) {
        pickedDishId = String(baseEligible[0]?._id || "");
        relaxedCategoryRule = true;
        if (avoidRepeatsEnabled) relaxedCrossWeekRule = true;
      } else {
        pickedDishId = String(ranked[0].dish._id);
        relaxedSameWeekRule = true;
      }
      const choice = ranked.find(r => String(r.dish._id) === pickedDishId);
      explanations.push({ date: formatDateISO(day.date), meal: currentMeal, name: choice.dish.name,
        reasons: [...choice.reasons, baseEligible.length ? "sin repetir plato esta semana" : "variedad limitada"] });
      assigned.push(day);
      clearSnapshot(day);
      day.mainDishId = pickedDishId;
      day.isLeftovers = false;
      day.leftoversSourceDate = null;
      day.leftoversSourceMealType = null;
      day.leftoversSourceDishId = null;
      day.leftoversSourceDishName = null;
      day.includeMainIngredients = !isDinnerMeal(currentMeal) || dinnerIncludeInShopping
        || (household?.ingredientPolicy !== "never" && req.body.includeMainIngredients === true);
      day.includeSideIngredients = isDinnerMeal(currentMeal) ? dinnerIncludeInShopping : true;
      applyAttendeesToDay(day, diners);
      usedInCurrentWeek.add(pickedDishId);
      const pickedCategoryId = dishCategoryKey(candidateById.get(pickedDishId));
      if (pickedCategoryId) {
        usedCategoryIds.add(pickedCategoryId);
      }
      assignedCount += 1;
    }

    const loads = new Map();
    const count = id => loads.set(String(id), (loads.get(String(id)) || 0) + 1);
    for (const slot of plan.days) if (slot.cookUserId) count(slot.cookUserId);
    for (const slot of assigned) {
      if (slot.cookUserId) continue;
      const available = members.filter(m => canAutoAssignCook(m,dayMealType(slot)))
        .sort((a,b) => (loads.get(String(a._id)) || 0) - (loads.get(String(b._id)) || 0) ||
          String(a._id).localeCompare(String(b._id)));
      if (available.length) { slot.cookUserId = available[0]._id; count(slot.cookUserId); }
    }
    if (!assigned.length) return res.json({ ok:true, plan, assignedCount:0, targetCount:targetDays.length,
      warnings:["Elige al menos un comensal."], warningCodes:["missing_diners"] });
    plan.$where = { updatedAt: plan.updatedAt };
    await plan.save();
    await notifyCookAssignments({
      effectiveHouseholdId,
      context: "randomize-week",
      assignments: assigned.map((day) => ({
        previousCookUserId: previousAssignments.get(formatDateISO(day.date) + dayMealType(day))?.cookUserId || null,
        day
      }))
    });
    const warning = await rebuildShoppingListBestEffort({
      monday,
      effectiveHouseholdId,
      context: "randomize-week"
    });

    const warnings = [];
    const warningCodes = [];
    if (missingDiners) {
      warnings.push("Elige comensales para los días que se han quedado sin menú.");
      warningCodes.push("missing_diners");
    }
    if (relaxedCrossWeekRule && avoidRepeatsEnabled) {
      warnings.push(
        `No se pudo evitar repetir platos en las ultimas ${avoidRepeatsWeeks} semanas por falta de platos disponibles. Se ha aplicado la regla hasta donde ha sido posible.`
      );
      warningCodes.push("avoid_repeats_relaxed");
    }
    if (relaxedCategoryRule) {
      warnings.push(
        "No se pudo evitar repetir categorías de plato en toda la semana por falta de variedad disponible. Se aplicó la regla hasta donde fue posible."
      );
      warningCodes.push("category_variety_relaxed");
    }
    if (relaxedSameWeekRule) {
      warnings.push(
        "No habia platos suficientes para evitar repeticiones dentro de la misma semana. Se permitieron repeticiones para completar la planificacion."
      );
      warningCodes.push("same_week_repeat_relaxed");
    }

    return res.json({
      ok: true,
      plan,
      assignedCount, explanations, seed,
      targetCount: targetDays.length,
      insufficient: assignedCount < targetDays.length,
      warnings,
      warningCodes,
      ...(warning ? { warning } : {})
    });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    if (error.name === "DocumentNotFoundError" || error.name === "VersionError")
      return res.status(409).json({ error:"Alguien ha cambiado el menú. Actualiza la semana." });
    logKitchenError("randomize-week", error, {
      weekStart: req.params.weekStart,
      userId: String(req.kitchenUser?._id || "")
    });
    return res.status(500).json({ ok: false, error: "No se pudo randomizar la semana." });
  }
});

router.post("/:weekStart/copy-from/:otherWeekStart", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    const otherWeekStart = parseISODate(req.params.otherWeekStart);
    if (!weekStart || !otherWeekStart) {
      return res.status(400).json({ ok: false, error: "Fecha inválida." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const sourceMonday = getWeekStart(otherWeekStart);

    const sourcePlan = await ensureWeekPlan(sourceMonday, effectiveHouseholdId);
    const targetPlan = await ensureWeekPlan(monday, effectiveHouseholdId);

    targetPlan.days = sourcePlan.days.map((day) => ({
      date: new Date(day.date),
      mealType: dayMealType(day),
      cookUserId: day.cookUserId,
      attendeeIds: Array.isArray(day.attendeeIds) ? dedupeIds(day.attendeeIds) : undefined,
      extraGuests: normalizeExtraGuests(day.extraGuests),
      attendeeCount: getTotalDiners(day.attendeeIds, day.extraGuests),
      cookTiming: day.cookTiming,
      servings: getTotalDiners(day.attendeeIds, day.extraGuests),
      mainDishId: day.mainDishId,
      includeMainIngredients: typeof day.includeMainIngredients === "boolean"
        ? day.includeMainIngredients
        : (dayMealType(day) === "dinner" ? false : true),
      sideDishId: day.sideDishId,
      includeSideIngredients: typeof day.includeSideIngredients === "boolean"
        ? day.includeSideIngredients
        : (dayMealType(day) === "dinner" ? false : true),
      leftoverSources:day.leftoverSources, leftoverText:day.leftoverText, leftoverPortion:day.leftoverPortion,
      isLeftovers: Boolean(day.isLeftovers),
      leftoversSourceDate: day.leftoversSourceDate || null,
      leftoversSourceMealType: day.leftoversSourceMealType || null,
      leftoversSourceDishId: day.leftoversSourceDishId || null,
      leftoversSourceDishName: day.leftoversSourceDishName || null,
      ingredientOverrides: day.ingredientOverrides,
      baseIngredientExclusions: day.baseIngredientExclusions
    }));

    await targetPlan.save();
    const ensuredTargetPlan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const warning = await rebuildShoppingListBestEffort({
      monday,
      effectiveHouseholdId,
      context: "copy-week"
    });
    return res.json({ ok: true, plan: ensuredTargetPlan, ...(warning ? { warning } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo copiar el plan semanal." });
  }
});

router.post("/:weekStart", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha de semana inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const { plan, created } = await createOrGetWeekPlan(monday, effectiveHouseholdId);

    return res.status(created ? 201 : 200).json({
      ok: true,
      weekStart: formatDateISO(monday),
      plan
    });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    if (error?.code === "WEEK_PLAN_INDEX_CONFLICT") {
      return res.status(409).json({ ok: false, error: error.message });
    }
    return res.status(500).json({ ok: false, error: "No se pudo crear el plan semanal." });
  }
});

router.get("/:weekStart/day/:date/leftovers", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    const date = parseISODate(req.params.date);
    if (!weekStart || !date) return res.status(400).json({ ok: false, error: "Fecha invalida." });

    const mealType = normalizeMealType(req.query?.mealType || "dinner");
    if (!isDinnerMeal(mealType)) {
      return res.status(400).json({ ok: false, error: "Las sobras solo aplican a cenas." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    await ensureWeekPlan(monday, effectiveHouseholdId);

    const endDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const startDate = new Date(endDate);
    startDate.setUTCDate(startDate.getUTCDate() - 7);
    const fromWeek = getWeekStart(startDate);

    const plans = await KitchenWeekPlan.find(
      buildScopedFilter(effectiveHouseholdId, { weekStart: { $gte: fromWeek, $lte: monday } })
    )
      .select("weekStart days.date days.mainDishId days.mealType days.isLeftovers")
      .lean();

    const candidateDays = [];
    const dishIds = new Set();
    for (const plan of plans) {
      for (const day of plan.days || []) {
        const dayDate = day?.date ? new Date(day.date) : null;
        if (!dayDate) continue;
        if (dayDate < startDate || dayDate > endDate || (+dayDate === +endDate && dayMealType(day) === "dinner")) continue;
        if (!day?.mainDishId) continue;
        if (day?.isLeftovers) continue;
        const dishId = String(day.mainDishId);
        dishIds.add(dishId);
        candidateDays.push({
          date: dayDate.toISOString().slice(0, 10),
          mealType: dayMealType(day),
          mainDishId: dishId
        });
      }
    }

    const dishes = dishIds.size
      ? await resolveDishCatalogForHousehold({
          Model: KitchenDish,
          householdId: effectiveHouseholdId,
          ids: Array.from(dishIds)
        })
      : [];
    const dishNameById = new Map(dishes.map((dish) => [String(dish._id), dish.name]));

    const leftovers = candidateDays
      .map((item) => ({
        ...item,
        dishName: dishNameById.get(item.mainDishId) || "Plato"
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));

    return res.json({ ok: true, leftovers });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("list-leftovers", error, {
      weekStart: req.params.weekStart,
      date: req.params.date,
      userId: String(req.kitchenUser?._id || "")
    });
    return res.status(500).json({ ok: false, error: "No se pudieron cargar las sobras disponibles." });
  }
});

router.post("/:weekStart/day/:date/move", requireAuth, async (req, res) => {
  try {
    if (!isHouseholdAdmin(req.kitchenUser)) {
      return res.status(403).json({ ok: false, error: "Solo owner/admin puede mover asignaciones entre días." });
    }

    const weekStart = parseISODate(req.params.weekStart);
    const sourceDate = parseISODate(req.params.date);
    const targetDate = parseISODate(req.body?.targetDate);
    if (!weekStart || !sourceDate || !targetDate) {
      return res.status(400).json({ ok: false, error: "Debes indicar fecha origen, destino y semana válidas." });
    }

    const monday = getWeekStart(weekStart);
    if (getWeekStart(targetDate).getTime() !== monday.getTime()) {
      return res.status(400).json({ ok: false, error: "Solo puedes mover platos dentro de la misma semana." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const mealType = normalizeMealType(req.query?.mealType || req.body?.mealType || "lunch");
    const sourceDay = findDayByDateAndMeal(plan, sourceDate, mealType);
    const targetDay = findDayByDateAndMeal(plan, targetDate, mealType);

    if (!sourceDay || !targetDay) {
      return res.status(404).json({ ok: false, error: "No encontramos los días de origen o destino en esa semana." });
    }

    if (sourceDay.isLeftovers || targetDay.isLeftovers) {
      return res.status(409).json({error:"Quita la reserva de sobras antes de intercambiar estos platos."});
    }
    const cloneIngredientOverrides = (items = []) => (
      Array.isArray(items)
        ? items.map((item) => ({
          displayName: item.displayName,
          canonicalName: item.canonicalName,
          ...(item.ingredientId ? { ingredientId: item.ingredientId } : {})
        }))
        : []
    );
    const cloneAttendeeIds = (items = []) => (
      Array.isArray(items) ? dedupeIds(items) : []
    );

    const sourceSnapshot = {
      ...snapshotAssignment(sourceDay),
      mealType: dayMealType(sourceDay),
      cookTiming: sourceDay.cookTiming || "previous_day",
      includeMainIngredients: typeof sourceDay.includeMainIngredients === "boolean"
        ? sourceDay.includeMainIngredients
        : (dayMealType(sourceDay) === "dinner" ? false : true),
      sideDishId: sourceDay.sideDishId || null,
      includeSideIngredients: typeof sourceDay.includeSideIngredients === "boolean"
        ? sourceDay.includeSideIngredients
        : (dayMealType(sourceDay) === "dinner" ? false : true),
      isLeftovers: Boolean(sourceDay.isLeftovers),
      leftoversSourceDate: sourceDay.leftoversSourceDate || null,
      leftoversSourceMealType: sourceDay.leftoversSourceMealType || null,
      leftoversSourceDishId: sourceDay.leftoversSourceDishId || null,
      leftoversSourceDishName: sourceDay.leftoversSourceDishName || null,
      ingredientOverrides: cloneIngredientOverrides(sourceDay.ingredientOverrides),
      baseIngredientExclusions: normalizeBaseIngredientExclusions(sourceDay.baseIngredientExclusions),
      attendanceEdited: sourceDay.attendanceEdited,
      attendeeIds: cloneAttendeeIds(sourceDay.attendeeIds),
      extraGuests: normalizeExtraGuests(sourceDay.extraGuests)
    };
    const targetSnapshot = {
      ...snapshotAssignment(targetDay),
      mealType: dayMealType(targetDay),
      cookTiming: targetDay.cookTiming || "previous_day",
      includeMainIngredients: typeof targetDay.includeMainIngredients === "boolean"
        ? targetDay.includeMainIngredients
        : (dayMealType(targetDay) === "dinner" ? false : true),
      sideDishId: targetDay.sideDishId || null,
      includeSideIngredients: typeof targetDay.includeSideIngredients === "boolean"
        ? targetDay.includeSideIngredients
        : (dayMealType(targetDay) === "dinner" ? false : true),
      isLeftovers: Boolean(targetDay.isLeftovers),
      leftoversSourceDate: targetDay.leftoversSourceDate || null,
      leftoversSourceMealType: targetDay.leftoversSourceMealType || null,
      leftoversSourceDishId: targetDay.leftoversSourceDishId || null,
      leftoversSourceDishName: targetDay.leftoversSourceDishName || null,
      ingredientOverrides: cloneIngredientOverrides(targetDay.ingredientOverrides),
      baseIngredientExclusions: normalizeBaseIngredientExclusions(targetDay.baseIngredientExclusions),
      attendanceEdited: targetDay.attendanceEdited,
      attendeeIds: cloneAttendeeIds(targetDay.attendeeIds),
      extraGuests: normalizeExtraGuests(targetDay.extraGuests)
    };

    sourceDay.cookUserId = targetSnapshot.cookUserId;
    sourceDay.cookTiming = targetSnapshot.cookTiming;
    sourceDay.attendanceEdited = targetSnapshot.attendanceEdited;
    sourceDay.servings = targetSnapshot.servings;
    sourceDay.mainDishId = targetSnapshot.mainDishId;
    sourceDay.includeMainIngredients = targetSnapshot.includeMainIngredients;
    sourceDay.sideDishId = targetSnapshot.sideDishId;
    sourceDay.includeSideIngredients = targetSnapshot.includeSideIngredients;
    sourceDay.isLeftovers = targetSnapshot.isLeftovers;
    sourceDay.leftoversSourceDate = targetSnapshot.leftoversSourceDate;
    sourceDay.leftoversSourceMealType = targetSnapshot.leftoversSourceMealType;
    sourceDay.leftoversSourceDishId = targetSnapshot.leftoversSourceDishId;
    sourceDay.leftoversSourceDishName = targetSnapshot.leftoversSourceDishName;
    sourceDay.ingredientOverrides = targetSnapshot.ingredientOverrides;
    sourceDay.baseIngredientExclusions = targetSnapshot.baseIngredientExclusions;
    applyAttendeesToDay(sourceDay, targetSnapshot.attendeeIds, targetSnapshot.extraGuests);

    targetDay.cookUserId = sourceSnapshot.cookUserId;
    targetDay.cookTiming = sourceSnapshot.cookTiming;
    targetDay.attendanceEdited = sourceSnapshot.attendanceEdited;
    targetDay.servings = sourceSnapshot.servings;
    targetDay.mainDishId = sourceSnapshot.mainDishId;
    targetDay.includeMainIngredients = sourceSnapshot.includeMainIngredients;
    targetDay.sideDishId = sourceSnapshot.sideDishId;
    targetDay.includeSideIngredients = sourceSnapshot.includeSideIngredients;
    targetDay.isLeftovers = sourceSnapshot.isLeftovers;
    targetDay.leftoversSourceDate = sourceSnapshot.leftoversSourceDate;
    targetDay.leftoversSourceMealType = sourceSnapshot.leftoversSourceMealType;
    targetDay.leftoversSourceDishId = sourceSnapshot.leftoversSourceDishId;
    targetDay.leftoversSourceDishName = sourceSnapshot.leftoversSourceDishName;
    targetDay.ingredientOverrides = sourceSnapshot.ingredientOverrides;
    targetDay.baseIngredientExclusions = sourceSnapshot.baseIngredientExclusions;
    applyAttendeesToDay(targetDay, sourceSnapshot.attendeeIds, sourceSnapshot.extraGuests);

    await plan.save();
    await notifyCookAssignments({
      effectiveHouseholdId,
      context: "move-day",
      assignments: [
        {
          previousCookUserId: sourceSnapshot.cookUserId,
          day: sourceDay
        },
        {
          previousCookUserId: targetSnapshot.cookUserId,
          day: targetDay
        }
      ]
    });
    const warning = await rebuildShoppingListBestEffort({
      monday,
      effectiveHouseholdId,
      context: "move-day"
    });
    return res.json({ ok: true, plan, ...(warning ? { warning } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logKitchenError("move-day", error, {
      weekStart: req.params.weekStart,
      date: req.params.date,
      userId: String(req.kitchenUser?._id || "")
    });
    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({ ok: false, error: "Datos inválidos al mover la asignación." });
    }
    return res.status(500).json({ ok: false, error: "No se pudo mover la asignación de día." });
  }
});

router.get("/:weekStart/summary", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const plan = await ensureWeekPlan(monday, effectiveHouseholdId);
    const members = await loadHouseholdMembers(effectiveHouseholdId);
    for (const day of plan.days || []) {
      const mealType = dayMealType(day);
      const defaultAttendeeIds = buildDefaultAttendeeIds(members, mealType);
      applyAttendeesToDay(day, resolveDayAttendeeIds(day, defaultAttendeeIds, mealType));
    }
    const dishIds = plan.days.flatMap((day) => [day.mainDishId, day.sideDishId, day.leftoversSourceDishId]).filter(Boolean);
    const dishes = await resolveDishCatalogForHousehold({
      Model: KitchenDish,
      householdId: effectiveHouseholdId,
      ids: dishIds
    });

    res.json({ ok: true, weekStart: formatDateISO(monday), plan, dishes });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo cargar el resumen semanal." });
  }
});

export default router;
