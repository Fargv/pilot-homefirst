import {preferences,reviewedReceipt} from "../receipt.js";
import { findShoppingItem } from "../shoppingItemSelection.js";
import express from "express";
import { Category } from "../models/Category.js";
import { Store } from "../models/Store.js";
import { KitchenIngredient } from "../models/KitchenIngredient.js";
import { KitchenUser } from "../models/KitchenUser.js";
import { Household } from "../models/Household.js";
import { requireAuth, requireDiod } from "../middleware.js";
import { formatDateISO, getWeekStart, parseISODate } from "../utils/dates.js";
import {
  buildScopedFilter,
  getEffectiveHouseholdId,
  handleHouseholdError
} from "../householdScope.js";
import { ensureShoppingList, rebuildShoppingList, repairShoppingListItems } from "../shoppingService.js";
import { CATALOG_SCOPES } from "../utils/catalogScopes.js";
import { normalizeIngredientName } from "../utils/normalize.js";
import { calculateWeeklyBudget } from "../utils/budget.js";
import {
  DEFAULT_CATEGORY_COLOR_BG,
  DEFAULT_CATEGORY_COLOR_TEXT,
  DEFAULT_CATEGORY_NAME,
  DEFAULT_CATEGORY_SLUG,
  ensureDefaultCategory
} from "../utils/categoryMatching.js";
import {
  attachItemsToPurchaseSession,
  completePurchaseSession,
  detachItemsFromPurchaseSession,
  getPendingPurchaseSessions,
  markPurchaseSessionPendingConfirmation,
  updatePurchaseSessionStore
} from "../purchaseSessionService.js";
import { PurchaseSession } from "../models/PurchaseSession.js";
import { KitchenShoppingList } from "../models/KitchenShoppingList.js";
import { resolveHouseholdCapabilities } from "../capabilityResolver.js";

const router = express.Router();

function logShoppingError(context, error, extra = {}) {
  console.error(`[kitchen][shopping] ${context}`, {
    ...extra,
    message: error?.message,
    stack: error?.stack
  });
}


function normalizeStoreName(value = "") {
  return String(value).trim().toLowerCase();
}

function sortStores(stores = []) {
  return [...stores].sort((a, b) => {
    const orderA = Number.isFinite(a.order) ? a.order : Number.POSITIVE_INFINITY;
    const orderB = Number.isFinite(b.order) ? b.order : Number.POSITIVE_INFINITY;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.name || "").localeCompare(String(b.name || ""), "es", { sensitivity: "base" });
  });
}

function buildStoreVisibilityFilter(effectiveHouseholdId, extraFilter = {}) {
  return {
    ...extraFilter,
    $or: [
      { scope: "master", householdId: null },
      { scope: "household", householdId: effectiveHouseholdId }
    ]
  };
}

function buildCategoryVisibilityFilter(effectiveHouseholdId, extraFilter = {}) {
  return {
    ...extraFilter,
    $or: [
      { scope: CATALOG_SCOPES.MASTER, householdId: null },
      { scope: CATALOG_SCOPES.HOUSEHOLD, householdId: effectiveHouseholdId },
      { scope: CATALOG_SCOPES.OVERRIDE, householdId: effectiveHouseholdId }
    ]
  };
}

function toDateGroup(value) {
  if (!value) return "sin-fecha";
  return new Date(value).toISOString().slice(0, 10);
}

function isValidObjectId(value) {
  return Boolean(value) && /^[a-f\d]{24}$/i.test(String(value));
}

function parseAmount(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Number(parsed.toFixed(2));
}

function compareCategoryGroups(a, b) {
  const orderA = Number.isFinite(a?.categoryInfo?.order) ? a.categoryInfo.order : Number.POSITIVE_INFINITY;
  const orderB = Number.isFinite(b?.categoryInfo?.order) ? b.categoryInfo.order : Number.POSITIVE_INFINITY;
  if (orderA !== orderB) return orderA - orderB;
  return String(a?.categoryInfo?.name || "").localeCompare(String(b?.categoryInfo?.name || ""), "es", { sensitivity: "base" });
}

function normalizeShoppingItemForResponse(item, purchaserById) {
  const normalized = item.toObject ? item.toObject() : { ...item };
  return {
    ...normalized,
    itemId: normalized.itemId || normalized._id || null,
    categoryId: normalized.categoryId || null,
    storeId: normalized.storeId || null,
    purchaseSessionId: normalized.purchaseSessionId || null,
    purchasedBy: normalized.purchasedBy || null,
    purchasedAt: normalized.purchasedAt || null,
    purchasedByName: normalized.purchasedBy && isValidObjectId(normalized.purchasedBy)
      ? purchaserById.get(String(normalized.purchasedBy)) || "Usuario"
      : null
  };
}

function normalizeBudgetNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : null;
}

function buildBudgetFeatureUnavailablePayload() {
  return {
    ok: false,
    code: "BUDGET_FEATURE_NOT_AVAILABLE",
    message: "El presupuesto está disponible en los planes Pro y Premium."
  };
}

async function resolveHouseholdBudgetAccess(effectiveHouseholdId) {
  const household = await Household.findById(effectiveHouseholdId)
    .select("_id subscriptionPlan planSource betaPro monthlyBudget cycleStartDay")
    .lean();
  const access = await resolveHouseholdCapabilities(household);

  return {
    household,
    budgetFeatureEnabled: access.functional.budget
  };
}

async function buildBudgetSummary(weekStartDate, household, effectiveHouseholdId) {
  const monthlyBudget = normalizeBudgetNumber(household?.monthlyBudget);
  const cycleStartDay = Number.isFinite(Number(household?.cycleStartDay)) ? Number(household.cycleStartDay) : 1;
  const weeklyBudget = calculateWeeklyBudget({
    weekStart: weekStartDate,
    monthlyBudget,
    cycleStartDay
  });

  const completedSessions = await PurchaseSession.find({
    householdId: effectiveHouseholdId,
    status: "completed",
    weekStart: weekStartDate
  })
    .select("amount")
    .lean();

  const spent = Number(completedSessions.reduce((acc, session) => acc + (Number(session.amount) || 0), 0).toFixed(2));
  const available = weeklyBudget === null ? null : Number((weeklyBudget - spent).toFixed(2));

  return {
    monthlyBudget,
    cycleStartDay,
    weeklyBudget,
    spent,
    available
  };
}

async function buildPurchaseSessionSummary(session, storeNameById = new Map()) {
  if (!session) return null;
  return {
    id: session._id,
    weekStart: session.weekStart ? formatDateISO(session.weekStart) : null,
    status: session.status,
    itemCount: Array.isArray(session.itemIds) ? session.itemIds.length : 0,
    storeId: session.storeId || null,
    storeName: session.storeId ? storeNameById.get(String(session.storeId)) || "Supermercado no definido" : null,
    amount: normalizeBudgetNumber(session.amount),
    promptedAt: session.promptedAt || null,
    completedAt: session.completedAt || null,
    createdAt: session.createdAt || null,
    updatedAt: session.updatedAt || null
  };
}

async function buildWeeklyBudgetDetails(weekStartDate, effectiveHouseholdId, household) {
  const stores = sortStores(
    await Store.find(buildStoreVisibilityFilter(effectiveHouseholdId, { active: true }))
      .select("_id name")
      .lean()
  );
  const storeById = new Map(stores.map((store) => [String(store._id), store.name]));
  const budget = await buildBudgetSummary(weekStartDate, household, effectiveHouseholdId);
  const completedSessions = await PurchaseSession.find({
    householdId: effectiveHouseholdId,
    status: "completed",
    weekStart: weekStartDate
  })
    .sort({ completedAt: -1, updatedAt: -1 })
    .select("_id status itemIds storeId amount completedAt createdAt updatedAt weekStart")
    .lean();

  return {
    weekStart: formatDateISO(weekStartDate),
    budget,
    purchases: completedSessions.map((session) => ({
      id: session._id,
      completedAt: session.completedAt || session.updatedAt || session.createdAt || null,
      storeId: session.storeId || null,
      storeName: session.storeId ? storeById.get(String(session.storeId)) || "Supermercado no definido" : "Supermercado no definido",
      amount: normalizeBudgetNumber(session.amount) ?? 0,
      itemCount: Array.isArray(session.itemIds) ? session.itemIds.length : 0
    }))
  };
}

async function getShoppingPayload(weekStartDate, effectiveHouseholdId, retries = 2) {
  // Opening a different week must never expire a household's unfinished trip.
  const [list, fallbackCategory] = await Promise.all([
    ensureShoppingList(weekStartDate, effectiveHouseholdId),
    ensureDefaultCategory({ Category, householdId: effectiveHouseholdId })
  ]);
  try {
    await repairShoppingListItems(list, effectiveHouseholdId, { fallbackCategory, context: "getShoppingPayload" });
  } catch (error) {
    if (error.name !== "VersionError" || retries <= 0) throw error;
    return getShoppingPayload(weekStartDate, effectiveHouseholdId, retries - 1);
  }

  const [categories, visibleStores, { household, budgetFeatureEnabled }] = await Promise.all([
    Category.find(buildCategoryVisibilityFilter(effectiveHouseholdId, { isArchived: { $ne: true } }))
      .select("_id name slug colorBg colorText order"),
    Store.find(buildStoreVisibilityFilter(effectiveHouseholdId, { active: true }))
      .select("_id name order scope householdId").lean(),
    resolveHouseholdBudgetAccess(effectiveHouseholdId)
  ]);
  const stores = sortStores(visibleStores);
  const storeById = new Map(stores.map((store) => [String(store._id), store.name]));
  const categoryById = new Map(categories.map((category) => [String(category._id), category]));
  const purchaserIds = Array.from(new Set(
    list.items
      .map((item) => item.purchasedBy)
      .filter((value) => isValidObjectId(value))
      .map((value) => String(value))
  ));
  const purchasers = purchaserIds.length
    ? await KitchenUser.find(buildScopedFilter(effectiveHouseholdId, { _id: { $in: purchaserIds } })).select("_id displayName")
    : [];
  const purchaserById = new Map(purchasers.map((person) => [String(person._id), person.displayName]));

  const pendingByCategory = list.items
    .filter((item) => item.status === "pending")
    .reduce((acc, item) => {
      const key = item.categoryId ? String(item.categoryId) : "uncategorized";
      const resolvedCategory = item.categoryId
        ? categoryById.get(String(item.categoryId)) || null
        : fallbackCategory || null;

      if (!acc.has(key)) {
        acc.set(key, {
          categoryId: resolvedCategory?._id || item.categoryId || null,
          categoryInfo: {
            name: resolvedCategory?.name || DEFAULT_CATEGORY_NAME,
            slug: resolvedCategory?.slug || DEFAULT_CATEGORY_SLUG,
            colorBg: resolvedCategory?.colorBg || DEFAULT_CATEGORY_COLOR_BG,
            colorText: resolvedCategory?.colorText || DEFAULT_CATEGORY_COLOR_TEXT,
            order: Number.isFinite(resolvedCategory?.order) ? resolvedCategory.order : null
          },
          items: []
        });
      }
      acc.get(key).items.push(normalizeShoppingItemForResponse(item, purchaserById));
      return acc;
    }, new Map());

  const purchasedByStoreDay = list.items
    .filter((item) => item.status === "purchased")
    .reduce((acc, item) => {
      const dateKey = toDateGroup(item.purchasedAt);
      const storeKey = item.storeId ? String(item.storeId) : "no-store";
      const key = `${dateKey}::${storeKey}::${item.purchaseSessionId || ""}`;
      if (!acc.has(key)) {
        const purchasedByName = item.purchasedBy && isValidObjectId(item.purchasedBy)
          ? purchaserById.get(String(item.purchasedBy)) || "Usuario"
          : "Usuario";
        acc.set(key, {
          storeId: item.storeId || null,
          storeName: item.storeId ? storeById.get(String(item.storeId)) || "Supermercado no definido" : "Supermercado no definido",
          purchasedDate: dateKey,
          startedAt: item.purchasedAt,
          purchasedByName,
          purchaseSessionId: item.purchaseSessionId || null,
          items: []
        });
      }
      acc.get(key).items.push(normalizeShoppingItemForResponse(item, purchaserById));
      return acc;
    }, new Map());

  const groupSessionIds = budgetFeatureEnabled
    ? Array.from(purchasedByStoreDay.values())
        .map((g) => g.purchaseSessionId)
        .filter((id) => id && isValidObjectId(String(id)))
    : [];
  const [pendingPurchaseSessions, budget, completedGroupSessions, history] = budgetFeatureEnabled
    ? await Promise.all([
        getPendingPurchaseSessions(effectiveHouseholdId, weekStartDate),
        buildBudgetSummary(weekStartDate, household, effectiveHouseholdId),
        groupSessionIds.length
          ? PurchaseSession.find({ householdId: effectiveHouseholdId, _id: { $in: groupSessionIds }, status: "completed" })
              .select("_id amount receiptDate").lean()
          : [],
        PurchaseSession.find({ householdId: effectiveHouseholdId, status: "completed" })
          .sort({ completedAt: -1 }).limit(30).select("issuer aliases storeId amount").lean()
      ])
    : [[], null, [], []];
  const latestOpenPurchaseSession = pendingPurchaseSessions[0] || null;
  const completedGroupSessionById = new Map(completedGroupSessions.map((s) => [String(s._id), s]));
  return {
    list,
    stores,
    needsRebuild: Boolean(list.pendingRebuild),
    receiptPreferences: preferences(history,storeById),
    budget,
    featureAvailability: {
      budget: budgetFeatureEnabled
    },
    pendingByCategory: Array.from(pendingByCategory.values())
      .sort(compareCategoryGroups),
    purchasedByStoreDay: Array.from(purchasedByStoreDay.values()).sort(
      (a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime()
    ).map((group) => {
      const { purchaseSessionId, ...groupRest } = group;
      const completedSession = budgetFeatureEnabled && purchaseSessionId
        ? completedGroupSessionById.get(String(purchaseSessionId))
        : null;
      return {
        ...groupRest,
        purchaseSessionId: budgetFeatureEnabled && purchaseSessionId ? String(purchaseSessionId) : null,
        completed: Boolean(completedSession),
        receiptDate: completedSession?.receiptDate || null,
        sessionAmount: completedSession?.amount != null ? normalizeBudgetNumber(completedSession.amount) : null
      };
    }),
    pendingPurchaseSessions: await Promise.all(pendingPurchaseSessions.map((session) => buildPurchaseSessionSummary(session, storeById))),
    currentPurchaseSession: await (async () => {
      const summary = await buildPurchaseSessionSummary(latestOpenPurchaseSession, storeById);
      if (!summary) return null;
      const sessionId = String(latestOpenPurchaseSession._id);
      const items = list.items
        .filter((item) => item.purchaseSessionId && String(item.purchaseSessionId) === sessionId)
        .map((item) => ({
          name: item.displayName || item.canonicalName || item.name || "—",
          occurrences: Number(item.occurrences) || 1
        }));
      return { ...summary, items };
    })()
  };
}

async function validateStoreSelection(storeId, effectiveHouseholdId) {
  if (!storeId) return null;
  const store = await Store.findOne(buildStoreVisibilityFilter(effectiveHouseholdId, { _id: storeId, active: true }))
    .select("_id")
    .lean();
  return store ? store._id : null;
}

router.get("/:weekStart", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);

    res.json({ ok: true, weekStart: formatDateISO(monday), ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logShoppingError("get-list", error, { weekStart: req.params.weekStart, userId: String(req.kitchenUser?._id || "") });
    return res.status(500).json({ ok: false, error: "No se pudo cargar la lista de compra." });
  }
});

router.post("/:weekStart/rebuild", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    await rebuildShoppingList(monday, effectiveHouseholdId);
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);

    res.json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logShoppingError("rebuild", error, { weekStart: req.params.weekStart, userId: String(req.kitchenUser?._id || "") });
    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({ ok: false, error: "Datos inválidos al reconstruir la lista." });
    }
    return res.status(500).json({ ok: false, error: "No se pudo reconstruir la lista de compra." });
  }
});


async function addShoppingItem(req, res) {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const { ingredientId, categoryId, storeId, occurrences } = req.body || {};
    if (!ingredientId) {
      return res.status(400).json({ ok: false, error: "Debes indicar ingrediente." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);

    const ingredient = await KitchenIngredient.findOne({
      _id: ingredientId,
      isArchived: { $ne: true },
      active: true,
      $or: [
        { scope: CATALOG_SCOPES.MASTER, householdId: null },
        { scope: CATALOG_SCOPES.HOUSEHOLD, householdId: effectiveHouseholdId },
        { scope: CATALOG_SCOPES.OVERRIDE, householdId: effectiveHouseholdId }
      ]
    }).select("_id name canonicalName categoryId");

    if (!ingredient) {
      return res.status(404).json({ ok: false, error: "Ingrediente no encontrado." });
    }

    const fallbackCategory = ingredient.categoryId || null;
    const resolvedCategoryId = categoryId || fallbackCategory;
    if (!resolvedCategoryId) {
      return res.status(400).json({ ok: false, error: "Debes indicar una categoría válida." });
    }

    const category = await Category.findOne(buildCategoryVisibilityFilter(effectiveHouseholdId, {
      _id: resolvedCategoryId,
      active: true,
      isArchived: { $ne: true }
    })).select("_id");

    if (!category) {
      return res.status(404).json({ ok: false, error: "Categoría no encontrada." });
    }

    const normalizedCanonicalName = normalizeIngredientName(ingredient.canonicalName || ingredient.name);
    const existingItem = list.items.find((current) =>
      current.status === "pending" && current.source !== "plan" && !current.fromDishes?.length &&
      current.ingredientId && String(current.ingredientId) === String(ingredient._id)
    );

    if (existingItem) {
      const increment = Number.isFinite(Number(occurrences)) && Number(occurrences) > 0 ? Number(occurrences) : 1;
      existingItem.occurrences = Math.max(1, Number(existingItem.occurrences || 1) + increment);
      existingItem.categoryId = existingItem.categoryId || category._id;
    } else {
      list.items.push({
        ingredientId: ingredient._id,
        categoryId: category._id,
        displayName: ingredient.name,
        canonicalName: normalizedCanonicalName,
        occurrences: Number.isFinite(Number(occurrences)) && Number(occurrences) > 0 ? Number(occurrences) : 1,
        source: "manual",
        status: "pending",
        storeId: await validateStoreSelection(storeId, effectiveHouseholdId),
        fromDishes: []
      });
    }

    await list.save();

    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.status(201).json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo añadir el item manual." });
  }
}

router.post("/:weekStart/items", requireAuth, addShoppingItem);
router.post("/:weekStart/items/manual", requireAuth, addShoppingItem);

router.delete("/:weekStart/items/:itemId", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);

    const previousLength = list.items.length;
    const itemToRemove = list.items.find((item) => String(item.itemId || item._id || "") === String(req.params.itemId));
    const undoSnapshot = itemToRemove && !itemToRemove.purchaseSessionId
      ? (itemToRemove.toObject ? itemToRemove.toObject() : { ...itemToRemove })
      : null;
    if (itemToRemove?.purchaseSessionId) {
      await detachItemsFromPurchaseSession({
        householdId: effectiveHouseholdId,
        userId: req.kitchenUser._id,
        items: [itemToRemove]
      });
    }
    list.items = list.items.filter((item) => String(item.itemId || item._id || "") !== String(req.params.itemId));

    if (list.items.length === previousLength) {
      return res.status(404).json({ ok: false, error: "Item no encontrado en la lista." });
    }

    await list.save();
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, ...payload, ...(undoSnapshot ? { undoSnapshot, undoVersion: list.__v } : {}) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo eliminar el item." });
  }
});

router.post("/:weekStart/items/:itemId/undo-delete", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });
    const snapshot = req.body?.snapshot;
    const expectedVersion = Number(req.body?.expectedVersion);
    if (!snapshot || String(snapshot.itemId) !== String(req.params.itemId) || !snapshot.displayName || !snapshot.canonicalName || !Number.isInteger(expectedVersion)) {
      return res.status(400).json({ ok: false, error: "No se pudo validar la restauración del producto." });
    }
    if (snapshot.purchaseSessionId) return res.status(409).json({ ok: false, error: "Este producto está vinculado a una compra y no se puede restaurar desde aquí." });
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);
    if (list.__v !== expectedVersion) return res.status(409).json({ ok: false, error: "La lista ha cambiado desde que eliminaste el producto. Recarga para ver los cambios actuales." });
    if (list.items.some((item) => String(item.itemId) === String(snapshot.itemId))) {
      return res.status(409).json({ ok: false, error: "El producto ya está en la lista." });
    }
    list.items.push(snapshot);
    await list.save();
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo restaurar el producto." });
  }
});

// Counts only. Physical quantities come from recipes and are never multiplied here.
export async function changeOccurrences(householdId, weekStart, id, delta) {
  const itemId = new KitchenShoppingList.base.Types.ObjectId(id);
  const items = { $map: { input: "$items", as: "row", in: {
    $cond: [{ $eq: ["$$row.itemId", itemId] },
      { $mergeObjects: ["$$row", { occurrences: { $add: [{ $ifNull: ["$$row.occurrences", 1] }, delta] } }] },
      "$$row"]
  } } };
  const result = await KitchenShoppingList.updateOne({ householdId, weekStart, "items.itemId": itemId },
    [{ $set: { items: { $filter: { input: items, as: "row", cond: { $or: [
      { $ne: ["$$row.itemId", itemId] }, { $gt: ["$$row.occurrences", 0] }
    ] } } }, __v: { $add: [{ $ifNull: ["$__v", 0] }, 1] } } }], { updatePipeline: true });
  return result.matchedCount;
}

router.put("/:weekStart/items/:itemId/occurrences", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha invalida." });

    const delta = Number(req.body?.delta);
    if (!Number.isFinite(delta) || delta === 0 || !Number.isInteger(delta)) {
      return res.status(400).json({ ok: false, error: "Debes indicar un delta entero distinto de 0." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    if (!/^[a-f0-9]{24}$/i.test(req.params.itemId) || !Number.isSafeInteger(delta)) {
      return res.status(400).json({ ok: false, error: "Cantidad o producto no válido." });
    }
    const updated = await changeOccurrences(effectiveHouseholdId, monday, req.params.itemId, delta);
    if (!updated) return res.status(404).json({ ok: false, error: "El producto ya no está en la lista." });
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar la cantidad del item." });
  }
});

router.get("/:weekStart/budget", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const { household, budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    if (!budgetFeatureEnabled) {
      return res.status(403).json(buildBudgetFeatureUnavailablePayload());
    }
    const monday = getWeekStart(weekStart);
    const payload = await buildWeeklyBudgetDetails(monday, effectiveHouseholdId, household);

    return res.json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    logShoppingError("get-budget-details", error, {
      weekStart: req.params.weekStart,
      userId: String(req.kitchenUser?._id || "")
    });
    return res.status(500).json({ ok: false, error: "No se pudo cargar el presupuesto semanal." });
  }
});
router.put("/:weekStart/item", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const { canonicalName, status, ingredientId, storeId } = req.body;
    if (!canonicalName && !ingredientId) {
      return res.status(400).json({ ok: false, error: "Ingrediente inválido." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const { budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);
    await repairShoppingListItems(list, effectiveHouseholdId, {
      context: "update-item"
    });

    const item = findShoppingItem(list.items, req.body);

    if (!item) return res.status(404).json({ ok: false, error: "Ingrediente no encontrado en la lista." });

    const normalizedStatus = status === "purchased" ? "purchased" : "pending";
    if (req.body.offlineScope) {
      if (req.body.offlineScope !== String(req.kitchenUser._id) + "/" + String(effectiveHouseholdId))
        return res.status(403).json({ ok: false, error: "El hogar activo ha cambiado." });
      if (item.status === normalizedStatus) return res.json({ ok: true, unchanged: true });
      if (item.status !== req.body.expectedStatus || item.purchaseSessionId)
        return res.status(409).json({ ok: false, error: "Compra modificada. Revisa la lista antes de cambiarla." });
      list.$where = { updatedAt: list.updatedAt };
    }
    if (item.status === normalizedStatus) {
      return res.json({ ok: true, ...await getShoppingPayload(monday, effectiveHouseholdId) });
    }
    item.status = normalizedStatus;
    if (normalizedStatus === "purchased") {
      const validatedStoreId = await validateStoreSelection(storeId, effectiveHouseholdId);
      item.purchasedBy = req.kitchenUser._id;
      item.purchasedAt = new Date();
      item.storeId = validatedStoreId;
      if (budgetFeatureEnabled) {
        await attachItemsToPurchaseSession({
          householdId: effectiveHouseholdId,
          weekStart: monday,
          userId: req.kitchenUser._id,
          items: [item],
          storeId: validatedStoreId
        });
      } else {
        item.purchaseSessionId = null;
      }
    } else {
      await detachItemsFromPurchaseSession({
        householdId: effectiveHouseholdId,
        userId: req.kitchenUser._id,
        items: [item]
      });
      item.purchasedBy = null;
      item.purchasedAt = null;
      item.storeId = null;
    }

    await list.save();
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    res.json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar la lista de compra." });
  }
});

router.put("/:weekStart/item/store", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const { canonicalName, ingredientId, storeId } = req.body;
    if (!canonicalName && !ingredientId) {
      return res.status(400).json({ ok: false, error: "Ingrediente inválido." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);
    await repairShoppingListItems(list, effectiveHouseholdId, {
      context: "update-item-store"
    });

    const item = findShoppingItem(list.items, req.body);

    if (!item || item.status !== "purchased") {
      return res.status(404).json({ ok: false, error: "Ingrediente comprado no encontrado." });
    }

    const validatedStoreId = await validateStoreSelection(storeId, effectiveHouseholdId);
    item.storeId = validatedStoreId;
    if (item.purchaseSessionId) {
      await updatePurchaseSessionStore({
        householdId: effectiveHouseholdId,
        sessionId: item.purchaseSessionId,
        userId: req.kitchenUser._id,
        storeId: validatedStoreId
      });
    }
    await list.save();

    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar el supermercado." });
  }
});

router.put("/:weekStart/items/status", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const normalizedStatus = req.body?.status === "purchased" ? "purchased" : req.body?.status === "pending" ? "pending" : null;
    if (!normalizedStatus) {
      return res.status(400).json({ ok: false, error: "Estado inválido." });
    }

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const { budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);
    await repairShoppingListItems(list, effectiveHouseholdId, {
      context: "bulk-update-status"
    });

    let changed = false;
    if (normalizedStatus === "purchased") {
      const validatedStoreId = await validateStoreSelection(req.body?.storeId, effectiveHouseholdId);
      const now = new Date();
      const changedItems = [];
      for (const item of list.items) {
        if (item.status !== "pending") continue;
        item.status = "purchased";
        item.purchasedBy = req.kitchenUser._id;
        item.purchasedAt = now;
        item.storeId = validatedStoreId;
        changedItems.push(item);
        changed = true;
      }
      if (changedItems.length) {
        if (budgetFeatureEnabled) {
          await attachItemsToPurchaseSession({
            householdId: effectiveHouseholdId,
            weekStart: monday,
            userId: req.kitchenUser._id,
            items: changedItems,
            storeId: validatedStoreId
          });
        } else {
          changedItems.forEach((item) => {
            item.purchaseSessionId = null;
          });
        }
      }
    } else {
      const changedItems = [];
      for (const item of list.items) {
        if (item.status !== "purchased") continue;
        changedItems.push(item);
        item.status = "pending";
        item.purchasedBy = null;
        item.purchasedAt = null;
        item.storeId = null;
        changed = true;
      }
      if (changedItems.length) {
        await detachItemsFromPurchaseSession({
        householdId: effectiveHouseholdId,
          userId: req.kitchenUser._id,
          items: changedItems
        });
      }
    }

    if (changed) {
      await list.save();
    }

    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, updated: changed, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar el estado en bloque." });
  }
});

router.get("/purchase-sessions/pending", requireAuth, async (req, res) => {
  try {
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const { budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    if (!budgetFeatureEnabled) {
      return res.status(403).json(buildBudgetFeatureUnavailablePayload());
    }
    const stores = sortStores(
      await Store.find(buildStoreVisibilityFilter(effectiveHouseholdId, { active: true }))
        .select("_id name")
        .lean()
    );
    const storeById = new Map(stores.map((store) => [String(store._id), store.name]));
    const sessions = await getPendingPurchaseSessions(effectiveHouseholdId);
    const sessionIds = sessions.map((s) => String(s._id));

    // Load items that belong to these sessions from all shopping lists
    const itemsBySessionId = new Map();
    if (sessionIds.length) {
      const lists = await KitchenShoppingList.find({
        householdId: effectiveHouseholdId,
        "items.purchaseSessionId": { $in: sessionIds }
      }).select("items").lean();
      for (const list of lists) {
        for (const item of list.items || []) {
          if (!item.purchaseSessionId) continue;
          const sid = String(item.purchaseSessionId);
          if (!sessionIds.includes(sid)) continue;
          if (!itemsBySessionId.has(sid)) itemsBySessionId.set(sid, []);
          itemsBySessionId.get(sid).push({
            name: item.displayName || item.canonicalName || "—",
            occurrences: Number(item.occurrences) || 1
          });
        }
      }
    }

    const summaries = await Promise.all(sessions.map((session) => buildPurchaseSessionSummary(session, storeById)));
    return res.json({
      ok: true,
      sessions: summaries.map((summary) => ({
        ...summary,
        items: itemsBySessionId.get(String(summary.id)) || []
      }))
    });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudieron cargar las compras pendientes." });
  }
});

router.post("/purchase-sessions/:sessionId/postpone", requireAuth, async (req, res) => {
  try {
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const { budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    if (!budgetFeatureEnabled) {
      return res.status(403).json(buildBudgetFeatureUnavailablePayload());
    }
    const session = await markPurchaseSessionPendingConfirmation({
      householdId: effectiveHouseholdId,
      sessionId: req.params.sessionId,
      userId: req.kitchenUser._id
    });
    if (!session) {
      return res.status(404).json({ ok: false, error: "Compra pendiente no encontrada." });
    }
    return res.json({ ok: true, sessionId: session._id, status: session.status });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo posponer la confirmación." });
  }
});

router.post("/purchase-sessions/:sessionId/complete", requireAuth, async (req, res) => {
  try {
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const { budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    if (!budgetFeatureEnabled) {
      return res.status(403).json(buildBudgetFeatureUnavailablePayload());
    }
    const amount = req.body?.amount === null ? null : parseAmount(req.body?.amount);
    if (amount === null && req.body?.amount !== null) {
      return res.status(400).json({ ok: false, error: "Debes indicar un importe válido." });
    }
    const validatedStoreId = await validateStoreSelection(req.body?.storeId, effectiveHouseholdId);
    let receipt;
    try { receipt=reviewedReceipt(req.body); }
    catch (err) { return res.status(400).json({ok:false,error:err.message}); }
    const session = await completePurchaseSession({
      receipt,
      householdId: effectiveHouseholdId,
      sessionId: req.params.sessionId,
      userId: req.kitchenUser._id,
      storeId: validatedStoreId,
      amount
    });
    if (!session) {
      return res.status(404).json({ ok: false, error: "Compra pendiente no encontrada." });
    }
    return res.json({ ok: true, sessionId: session._id, status: session.status });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo completar la compra." });
  }
});

router.put("/purchase-sessions/:sessionId/amount", requireAuth, async (req, res) => {
  try {
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const { budgetFeatureEnabled } = await resolveHouseholdBudgetAccess(effectiveHouseholdId);
    if (!budgetFeatureEnabled) {
      return res.status(403).json(buildBudgetFeatureUnavailablePayload());
    }
    const amount = parseAmount(req.body?.amount);
    if (amount === null) {
      return res.status(400).json({ ok: false, error: "Debes indicar un importe válido." });
    }
    const session = await PurchaseSession.findOne({
      _id: req.params.sessionId,
      householdId: effectiveHouseholdId,
      status: "completed"
    });
    if (!session) {
      return res.status(404).json({ ok: false, error: "Compra confirmada no encontrada." });
    }
    session.amount = amount;
    session.updatedByUserId = req.kitchenUser._id;
    await session.save();
    return res.json({ ok: true, sessionId: session._id, amount: normalizeBudgetNumber(session.amount) });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar el importe." });
  }
});

router.post("/:weekStart/purchased/assign-store", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const { storeId } = req.body;
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);
    await repairShoppingListItems(list, effectiveHouseholdId, {
      context: "assign-store"
    });
    const validatedStoreId = await validateStoreSelection(storeId, effectiveHouseholdId);

    const today = new Date().toISOString().slice(0, 10);
    let changed = false;
    for (const item of list.items) {
      if (item.status !== "purchased" || item.storeId || !item.purchasedAt) continue;
      if (toDateGroup(item.purchasedAt) !== today) continue;
      item.storeId = validatedStoreId;
      changed = true;
    }

    if (changed) await list.save();

    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, updated: changed, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo asignar el supermercado." });
  }
});

router.put("/:weekStart/purchased/group-store", requireAuth, async (req, res) => {
  try {
    const weekStart = parseISODate(req.params.weekStart);
    if (!weekStart) return res.status(400).json({ ok: false, error: "Fecha inválida." });

    const { purchasedDate, storeId } = req.body;
    if (!purchasedDate) return res.status(400).json({ ok: false, error: "Fecha del grupo requerida." });

    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const monday = getWeekStart(weekStart);
    const list = await ensureShoppingList(monday, effectiveHouseholdId);
    await repairShoppingListItems(list, effectiveHouseholdId, { context: "group-store" });
    const validatedStoreId = await validateStoreSelection(storeId, effectiveHouseholdId);

    let changed = false;
    for (const item of list.items) {
      if (item.status !== "purchased") continue;
      if (toDateGroup(item.purchasedAt) !== purchasedDate) continue;
      if (req.body.sessionId && String(item.purchaseSessionId) !== req.body.sessionId) continue;
      if ("previousStoreId" in req.body && String(item.storeId || "") !== String(req.body.previousStoreId || "")) continue;
      item.storeId = validatedStoreId;
      changed = true;
    }

    if (changed && isValidObjectId(req.body.sessionId)) {
      await PurchaseSession.updateOne({_id:req.body.sessionId,householdId:effectiveHouseholdId,weekStart:monday},{$set:{storeId:validatedStoreId}});
    }
    if (changed) await list.save();
    const payload = await getShoppingPayload(monday, effectiveHouseholdId);
    return res.json({ ok: true, updated: changed, ...payload });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo actualizar el supermercado del grupo." });
  }
});

router.post("/stores", requireAuth, async (req, res) => {
  try {
    const effectiveHouseholdId = getEffectiveHouseholdId(req.user);
    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ ok: false, error: "Debes indicar un nombre." });
    const canonicalName = normalizeStoreName(name);

    const store = await Store.findOneAndUpdate(
      { scope: "household", householdId: effectiveHouseholdId, canonicalName },
      { $setOnInsert: { scope: "household", householdId: effectiveHouseholdId, name, canonicalName } },
      { returnDocument: "after", upsert: true }
    );

    return res.status(201).json({ ok: true, store });
  } catch (error) {
    const handled = handleHouseholdError(res, error);
    if (handled) return handled;
    return res.status(500).json({ ok: false, error: "No se pudo crear la tienda." });
  }
});

router.get("/stores/master", requireAuth, requireDiod, async (req, res) => {
  const stores = sortStores(
    await Store.find({ scope: "master", householdId: null }).select("_id name canonicalName active order scope")
  );
  return res.json({ ok: true, stores });
});

router.post("/stores/master", requireAuth, requireDiod, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ ok: false, error: "Debes indicar un nombre." });
  const canonicalName = normalizeStoreName(name);
  const requestedOrder = Number(req.body?.order);

  const store = await Store.findOneAndUpdate(
    { scope: "master", householdId: null, canonicalName },
    {
      $set: {
        name,
        canonicalName,
        active: req.body?.active !== false,
        order: Number.isFinite(requestedOrder) ? requestedOrder : null,
        scope: "master",
        householdId: null
      }
    },
    { returnDocument: "after", upsert: true }
  );
  return res.status(201).json({ ok: true, store });
});

router.put("/stores/master/:storeId", requireAuth, requireDiod, async (req, res) => {
  const store = await Store.findOne({ _id: req.params.storeId, scope: "master", householdId: null });
  if (!store) return res.status(404).json({ ok: false, error: "Supermercado no encontrado." });

  if (req.body?.name !== undefined) {
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ ok: false, error: "Nombre inválido." });
    store.name = name;
    store.canonicalName = normalizeStoreName(name);
  }
  if (req.body?.active !== undefined) store.active = Boolean(req.body.active);
  if (req.body?.order !== undefined) {
    const requestedOrder = Number(req.body.order);
    store.order = Number.isFinite(requestedOrder) ? requestedOrder : null;
  }

  await store.save();
  return res.json({ ok: true, store });
});

router.delete("/stores/master/:storeId", requireAuth, requireDiod, async (req, res) => {
  const store = await Store.findOne({ _id: req.params.storeId, scope: "master", householdId: null });
  if (!store) return res.status(404).json({ ok: false, error: "Supermercado no encontrado." });
  store.active = false;
  await store.save();
  return res.json({ ok: true, store });
});

export default router;
