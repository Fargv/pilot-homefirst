import { KitchenShoppingList } from "./models/KitchenShoppingList.js";
import { KitchenWeekPlan } from "./models/KitchenWeekPlan.js";
import { KitchenDish } from "./models/KitchenDish.js";
import { KitchenIngredient } from "./models/KitchenIngredient.js";
import { Category } from "./models/Category.js";
import { buildScopedFilter } from "./householdScope.js";
import { normalizeIngredientName } from "./utils/normalize.js";
import {
  consolidateDayIngredients,
  getQuantityConsolidationKey,
  mergeCompatibleQuantities
} from "./utils/ingredientQuantities.js";
import { CATALOG_SCOPES } from "./utils/catalogScopes.js";
import { ensureDefaultCategory } from "./utils/categoryMatching.js";
import { resolveDishCatalogForHousehold } from "./utils/dishCatalog.js";
import mongoose from "mongoose";

const INGREDIENT_SCOPE_PRIORITY = {
  [CATALOG_SCOPES.OVERRIDE]: 0,
  [CATALOG_SCOPES.HOUSEHOLD]: 1,
  [CATALOG_SCOPES.MASTER]: 2
};

function compareByScopePriority(a, b) {
  const left = INGREDIENT_SCOPE_PRIORITY[a.scope] ?? 99;
  const right = INGREDIENT_SCOPE_PRIORITY[b.scope] ?? 99;
  return left - right;
}

function buildIngredientVisibilityFilter(effectiveHouseholdId, extraFilter = {}) {
  return {
    ...extraFilter,
    isArchived: { $ne: true },
    $or: [
      { scope: CATALOG_SCOPES.MASTER },
      { scope: CATALOG_SCOPES.HOUSEHOLD, householdId: effectiveHouseholdId },
      { scope: CATALOG_SCOPES.OVERRIDE, householdId: effectiveHouseholdId }
    ]
  };
}

function shouldIncludeMainInShopping(day) {
  if (day?.isLeftovers) return false;
  if (typeof day?.includeMainIngredients === "boolean") return day.includeMainIngredients;
  return day?.mealType === "dinner" ? false : true;
}

function shouldIncludeSideInShopping(day) {
  if (day?.isLeftovers) return false;
  if (typeof day?.includeSideIngredients === "boolean") return day.includeSideIngredients;
  return day?.mealType === "dinner" ? false : true;
}

export async function ensureShoppingList(weekStartDate, effectiveHouseholdId, rebuildId = null) {
  if (!rebuildId) {
    const existing = await KitchenShoppingList.findOne(buildScopedFilter(effectiveHouseholdId, { weekStart: weekStartDate }));
    if (existing) return existing;
  }
  return KitchenShoppingList.findOneAndUpdate(
    buildScopedFilter(effectiveHouseholdId, { weekStart: weekStartDate }),
    {
      ...(rebuildId ? { $set: { pendingRebuild: rebuildId } } : {}),
      $setOnInsert: {
        weekStart: weekStartDate,
        householdId: effectiveHouseholdId,
        items: []
      }
    },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  );
}

function deriveCanonicalName(item, fallbackSeed = "") {
  const normalized = normalizeIngredientName(
    item?.canonicalName || item?.displayName || fallbackSeed || ""
  );
  if (normalized) return normalized;
  if (item?.ingredientId) return `item-${String(item.ingredientId).toLowerCase()}`;
  return `item-${fallbackSeed || "sin-nombre"}`;
}

function ensureValidShoppingItemShape(item, index, fallbackCategoryId = null) {
  const next = { ...(item || {}) };
  const canonicalName = deriveCanonicalName(next, String(index + 1));
  const displayName = String(
    next.displayName || next.name || canonicalName || `Ingrediente ${index + 1}`
  ).trim();

  return {
    ...next,
    itemId: next.itemId || new mongoose.Types.ObjectId(),
    displayName,
    canonicalName,
    categoryId: next.categoryId || fallbackCategoryId || null
  };
}

function filterValidShoppingItems(items = [], context = "unknown") {
  const valid = [];
  let filteredCount = 0;

  items.forEach((rawItem, index) => {
    const item = rawItem || {};
    if (!item.displayName || !item.canonicalName) {
      filteredCount += 1;
      console.warn("[kitchen][shopping] filtering invalid item before save", {
        context,
        index,
        displayName: item.displayName,
        canonicalName: item.canonicalName,
        ingredientId: item.ingredientId ? String(item.ingredientId) : null
      });
      return;
    }
    valid.push(item);
  });

  return { valid, filteredCount };
}

function isManualShoppingItem(item) {
  if (item?.source === "manual") return true;
  if (item?.source === "plan") return false;
  return !Array.isArray(item?.fromDishes) || item.fromDishes.length === 0;
}

function isPlanShoppingItem(item) {
  return !isManualShoppingItem(item);
}

export function mergeRebuiltShoppingItems(builtItems, previousItems = [], fallbackCategoryId = null) {
  const previousPlanMap = new Map(
    previousItems
      .filter((item) => isPlanShoppingItem(item))
      .map((item) => [getQuantityConsolidationKey(item), item])
  );
  const rebuiltItems = builtItems.map((item, index) => {
    const shoppingItem = {
      ...item,
      quantity: item.quantity?.amount ?? item.quantity ?? null,
      unit: item.quantity?.unit || item.unit || null,
      source: "plan"
    };
    const normalizedItem = ensureValidShoppingItemShape(shoppingItem, index, fallbackCategoryId);
    const key = getQuantityConsolidationKey(normalizedItem);
    const previous = previousPlanMap.get(key);
    const nextStatus = previous?.status === "purchased" ? "purchased" : "pending";
    return {
      ...normalizedItem,
      itemId: previous?.itemId || normalizedItem.itemId,
      categoryId: normalizedItem.categoryId || fallbackCategoryId || null,
      fromDishes: normalizedItem.fromDishes,
      sources: normalizedItem.sources,
      status: nextStatus,
      purchasedBy: nextStatus === "purchased" ? previous?.purchasedBy || null : null,
      purchasedAt: nextStatus === "purchased" ? previous?.purchasedAt || null : null,
      storeId: nextStatus === "purchased" ? previous?.storeId || null : null,
      purchaseSessionId: nextStatus === "purchased" ? previous?.purchaseSessionId || null : null
    };
  });

  const preservedManualItems = previousItems
    .filter((item) => isManualShoppingItem(item))
    .map((item, index) => ensureValidShoppingItemShape(item, rebuiltItems.length + index, fallbackCategoryId));

  return [...rebuiltItems, ...preservedManualItems];
}

export function mergeShoppingIngredientContribution(merged, ingredient, protectedNames = null) {
  const normalizedCanonical = normalizeIngredientName(ingredient.canonicalName || ingredient.displayName);
  // Only combine planned contributions. Manual lines and stored purchase
  // identities are reconciled separately by mergeRebuiltShoppingItems.
  const key = getQuantityConsolidationKey(normalizedCanonical && !protectedNames?.has(normalizedCanonical)
    ? { ...ingredient, ingredientId: null, canonicalName: normalizedCanonical }
    : ingredient);
  if (!key) return merged;

  const current = merged.get(key) || {
    ingredientId: ingredient.ingredientId || null,
    categoryId: null,
    displayName: ingredient.displayName,
    canonicalName: normalizedCanonical,
    quantity: null,
    unit: null,
    occurrences: 0,
    fromDishes: [],
    sources: []
  };

  if (!current.ingredientId && ingredient.ingredientId) current.ingredientId = ingredient.ingredientId;
  current.occurrences += Number(ingredient.occurrences) || 1;
  if (ingredient.quantity && ingredient.unit) {
    const nextQuantity = { amount: ingredient.quantity.amount, unit: ingredient.unit };
    current.quantity = current.quantity
      ? mergeCompatibleQuantities(current.quantity, nextQuantity)
      : nextQuantity;
    current.unit = current.quantity?.unit || ingredient.unit;
  }
  current.fromDishes = Array.from(new Set([
    ...current.fromDishes.map(String),
    ...(ingredient.sources || []).map((source) => source?.dishId).filter(Boolean).map(String)
  ]));
  current.sources.push(...(ingredient.sources || []));
  merged.set(key, current);
  return merged;
}

export async function resolveShoppingItemIngredientData(items, effectiveHouseholdId, options = {}) {
  const fallbackCategoryId = options.fallbackCategoryId || null;
  const byId = new Map();
  const byCanonical = new Map();

  for (const item of items) {
    if (item?.ingredientId) byId.set(String(item.ingredientId), true);
    const canonical = normalizeIngredientName(item?.canonicalName || item?.displayName || "");
    if (canonical) byCanonical.set(canonical, true);
  }

  const ingredientFilters = [];
  const ids = Array.from(byId.keys()).filter((id) => mongoose.isValidObjectId(id));
  const canonicalNames = Array.from(byCanonical.keys());
  if (ids.length) ingredientFilters.push({ _id: { $in: ids } });
  if (canonicalNames.length) ingredientFilters.push({ canonicalName: { $in: canonicalNames } });
  if (!ingredientFilters.length) {
    const resolvedWithoutLookup = items.map((item) => {
      if (item?.categoryId || !fallbackCategoryId) return item;
      return { ...item, categoryId: fallbackCategoryId };
    });
    return { changed: resolvedWithoutLookup.some((item, index) => item !== items[index]), resolvedItems: resolvedWithoutLookup };
  }

  const ingredientDocs = await KitchenIngredient.find(
    buildIngredientVisibilityFilter(effectiveHouseholdId, { $or: ingredientFilters })
  )
    .select("_id canonicalName categoryId name scope")
    .lean();

  const sortedIngredients = ingredientDocs.sort(compareByScopePriority);
  const ingredientById = new Map(sortedIngredients.map((doc) => [String(doc._id), doc]));
  const ingredientByCanonical = new Map();
  sortedIngredients.forEach((doc) => {
    if (doc.canonicalName && !ingredientByCanonical.has(doc.canonicalName)) {
      ingredientByCanonical.set(doc.canonicalName, doc);
    }
  });

  let changed = false;
  const resolvedItems = items.map((item, index) => {
    const normalizedCanonical = normalizeIngredientName(item?.canonicalName || item?.displayName || "");
    const byExistingId = item?.ingredientId ? ingredientById.get(String(item.ingredientId)) : null;
    const byName = normalizedCanonical ? ingredientByCanonical.get(normalizedCanonical) : null;
    const resolved = byExistingId || byName || null;
    if (!resolved) {
      const ensuredItem = ensureValidShoppingItemShape(item, index, fallbackCategoryId);
      const previousCanonical = String(item?.canonicalName || "").trim();
      const previousDisplayName = String(item?.displayName || "").trim();
      if (!item?.categoryId || previousCanonical !== ensuredItem.canonicalName || previousDisplayName !== ensuredItem.displayName) {
        changed = true;
      }
      return ensuredItem;
    }

    const next = { ...item };
    if (!next.ingredientId || String(next.ingredientId) !== String(resolved._id)) {
      next.ingredientId = resolved._id;
      changed = true;
    }
    if (next.canonicalName !== resolved.canonicalName) {
      next.canonicalName = resolved.canonicalName;
      changed = true;
    }
    if (!next.displayName) {
      next.displayName = resolved.name;
      changed = true;
    }
    if (!next.canonicalName) {
      next.canonicalName = deriveCanonicalName(next, String(index + 1));
      changed = true;
    }
    const resolvedCategoryId = resolved.categoryId || fallbackCategoryId || null;
    if (!next.categoryId || String(next.categoryId) !== String(resolvedCategoryId || "")) {
      next.categoryId = resolvedCategoryId;
      changed = true;
    }
    return ensureValidShoppingItemShape(next, index, fallbackCategoryId);
  });

  return { changed, resolvedItems };
}

import { restoreMissingDiners } from "./weekPlanService.js";

export async function buildAggregatedFromWeek(weekStartDate, effectiveHouseholdId, previousItems = []) {
  const plan = await KitchenWeekPlan.findOne(
    buildScopedFilter(effectiveHouseholdId, { weekStart: weekStartDate })
  );
  if (!plan) return [];
  await restoreMissingDiners(plan, effectiveHouseholdId);

  const dishIds = plan.days.flatMap((day) => [day.mainDishId, day.sideDishId]).filter(Boolean);
  const dishes = await resolveDishCatalogForHousehold({
    Model: KitchenDish,
    householdId: effectiveHouseholdId,
    ids: dishIds
  });
  const dishMap = new Map(dishes.map((dish) => [dish._id.toString(), dish]));
  for (const dish of dishes) {
    if (dish.masterId) dishMap.set(String(dish.masterId), dish);
  }

  // Keep distinct legacy rows when merging them would lose an existing purchase.
  const identities = new Map();
  const protectedNames = new Set();
  for (const item of previousItems.filter(isPlanShoppingItem)) {
    const name = normalizeIngredientName(item.canonicalName || item.displayName);
    const group = identities.get(name) || { ids: new Set(), purchased: false };
    group.ids.add(String(item.ingredientId || ""));
    group.purchased ||= item.status === "purchased";
    identities.set(name, group);
    if (group.purchased && group.ids.size > 1) protectedNames.add(name);
  }
  const merged = aggregatePlanIngredients(plan.days, dishMap, protectedNames);
  const unresolved = await resolveShoppingItemIngredientData(Array.from(merged.values()), effectiveHouseholdId);
  return unresolved.resolvedItems;
}

export function aggregatePlanIngredients(days, dishMap, protectedNames = new Set()) {
  const merged = new Map();
  for (const day of days) {
    if (day?.isLeftovers || (day.attendanceEdited && !day.attendeeIds?.length && !day.extraGuests)) {
      continue;
    }
    const main = day.mainDishId ? dishMap.get(day.mainDishId.toString()) : null;
    const side = day.sideDishId ? dishMap.get(day.sideDishId.toString()) : null;
    const ingredients = consolidateDayIngredients({
      mainDish: main,
      sideDish: side,
      day,
      overrides: day.ingredientOverrides,
      baseExclusions: day.baseIngredientExclusions,
      includeMain: shouldIncludeMainInShopping(day),
      includeSide: shouldIncludeSideInShopping(day),
      sourceContext: {
        date: day?.date || null,
        day: (() => {
          const date = day?.date ? new Date(day.date) : null;
          return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
        })(),
        mealType: day?.mealType || null,
        mainDishId: day?.mainDishId || null,
        sideDishId: day?.sideDishId || null
      }
    });
    if (process.env.NODE_ENV !== "production") {
      const baseDishIngredients = [
        ...(main?.ingredients || []),
        ...(side?.ingredients || [])
      ].map((item) => String(item?.ingredientId || item?.canonicalName || "").trim().toLowerCase()).filter(Boolean);
      const excludedIngredientIds = (Array.isArray(day.baseIngredientExclusions) ? day.baseIngredientExclusions : [])
        .map((item) => String(item || "").trim().toLowerCase())
        .filter(Boolean);
      const extraIngredientIds = (Array.isArray(day.ingredientOverrides) ? day.ingredientOverrides : [])
        .map((item) => String(item?.ingredientId || item?.canonicalName || "").trim().toLowerCase())
        .filter(Boolean);
      const effectiveIngredientIds = ingredients
        .map((item) => String(item?.ingredientId || item?.canonicalName || "").trim().toLowerCase())
        .filter(Boolean);
      console.debug("[kitchen][shopping][effective-ingredients]", {
        day: day?.date ? new Date(day.date).toISOString().slice(0, 10) : null,
        baseDishIngredientIds: baseDishIngredients,
        excludedIngredientIds,
        extraIngredientIds,
        effectiveIngredientIds
      });
    }

    for (const ingredient of ingredients) {
      mergeShoppingIngredientContribution(merged, ingredient, protectedNames);
    }
  }

  return merged;
}

export async function rebuildShoppingList(weekStartDate, effectiveHouseholdId) {
  // Claim the rebuild before doing any work. The marker survives process failure.
  const ticket = new mongoose.Types.ObjectId();
  let list = await ensureShoppingList(weekStartDate, effectiveHouseholdId, ticket);
  const fallback = await ensureDefaultCategory({ Category, householdId: effectiveHouseholdId });
  for (let attempt = 0; attempt < 4; attempt++) {
    const previous = list.items.map(row => row.toObject());
    const built = await buildAggregatedFromWeek(weekStartDate, effectiveHouseholdId, previous);
    const resolved = await resolveShoppingItemIngredientData(built, effectiveHouseholdId, {
      fallbackCategoryId: fallback?._id || null
    });
    const merged = mergeRebuiltShoppingItems(resolved.resolvedItems, previous, fallback?._id || null);
    const { valid } = filterValidShoppingItems(merged, "rebuildShoppingList");
    const updated = await KitchenShoppingList.findOneAndUpdate(
      { _id: list._id, householdId: effectiveHouseholdId, pendingRebuild: ticket,
        __v: list.__v ?? null, updatedAt: list.updatedAt },
      { $set: { items: valid }, $unset: { pendingRebuild: 1 }, $inc: { __v: 1 } },
      { returnDocument: "after" }
    );
    if (updated) return updated;
    // Another shopper may have changed quantities or bought something in the meantime.
    list = await KitchenShoppingList.findOne({ _id: list._id, householdId: effectiveHouseholdId });
    if (!list) break;
    if (!list.pendingRebuild) return list;
    if (!ticket.equals(list.pendingRebuild)) break;
  }
  throw new Error("La lista cambió durante la actualización. Vuelve a intentarlo.");
}

export async function repairShoppingListItems(list, effectiveHouseholdId, options = {}) {
  const fallbackCategory = options.fallbackCategory || null;
  const resolved = await resolveShoppingItemIngredientData(
    (list.items || []).map((item) => (item?.toObject ? item.toObject() : item)),
    effectiveHouseholdId,
    { fallbackCategoryId: fallbackCategory?._id || null }
  );

  const normalizedItems = resolved.resolvedItems.map((item, index) =>
    ensureValidShoppingItemShape(item, index, fallbackCategory?._id || null)
  );
  const { valid, filteredCount } = filterValidShoppingItems(normalizedItems, options.context || "repairShoppingListItems");

  const changedByCount = valid.length !== (list.items || []).length;
  const generatedIds = list.items.some(item => item.$isDefault?.("itemId"));
  const changed = generatedIds || resolved.changed || filteredCount > 0 || changedByCount;
  if (changed) {
    // Mongoose passes $where directly to MongoDB, without casting string IDs.
    if (String(list.householdId) !== String(effectiveHouseholdId)) throw new Error("Hogar incorrecto");
    const previousFilter = list.$where;
    list.$where = { ...previousFilter, updatedAt: list.updatedAt, householdId: list.householdId };
    list.items = valid;
    list.increment();
    try {
      await list.save();
    } finally {
      list.$where = previousFilter;
    }
  }

  return { changed, filteredCount };
}
