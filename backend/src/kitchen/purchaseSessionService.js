import { PurchaseSession } from "./models/PurchaseSession.js";
import { KitchenShoppingList } from "./models/KitchenShoppingList.js";

export const OPEN_PURCHASE_SESSION_STATUSES = ["draft", "pending_confirmation"];

function uniqueObjectIds(values = []) {
  return Array.from(new Set(
    values
      .filter(Boolean)
      .map((value) => String(value))
  ));
}

async function syncSessionStoreToShoppingItems(sessionId, householdId, storeId) {
  await KitchenShoppingList.updateMany(
    { householdId, "items.purchaseSessionId": sessionId },
    { $set: { "items.$[row].storeId": storeId || null }, $inc: { __v: 1 } },
    { arrayFilters: [{ "row.purchaseSessionId": sessionId }] }
  );
}

function normalizeWeekStartKey(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export async function getLatestOpenPurchaseSession(householdId, weekStart = null) {
  if (!householdId) return null;
  const filter = {
    householdId,
    status: { $in: OPEN_PURCHASE_SESSION_STATUSES }
  };

  const normalizedWeekStart = normalizeWeekStartKey(weekStart);
  if (normalizedWeekStart) {
    const start = new Date(`${normalizedWeekStart}T00:00:00.000Z`);
    const end = new Date(start.getTime() + (24 * 60 * 60 * 1000));
    filter.weekStart = { $gte: start, $lt: end };
  }

  return PurchaseSession.findOne(filter).sort({ updatedAt: -1, createdAt: -1 });
}

export async function attachItemsToPurchaseSession({ householdId, weekStart, userId, items, storeId = null }) {
  const normalizedItems = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!normalizedItems.length) return null;

  const ids = uniqueObjectIds(normalizedItems.map(item => item.itemId || item._id));
  const session = await PurchaseSession.findOneAndUpdate(
    { householdId, weekStart, status: { $in: OPEN_PURCHASE_SESSION_STATUSES } },
    {
      $setOnInsert: { householdId, weekStart, status: "draft", createdByUserId: userId },
      $addToSet: { itemIds: { $each: ids } },
      $set: { updatedByUserId: userId, ...(storeId ? {storeId} : {}) }
    },
    { upsert: true, returnDocument: "after", sort: { updatedAt: -1 } }
  );

  normalizedItems.forEach((item) => {
    item.purchaseSessionId = session._id;
    if (session.storeId) {
      item.storeId = session.storeId;
    }
  });

  return session;
}

// Ticking an item again changes the shopping list, never a settled expense.
export async function detachItemsFromPurchaseSession({ householdId, userId, items }) {
  const sessions = new Map();
  for (const item of items.filter(Boolean)) {
    if (item.purchaseSessionId) {
      const key = String(item.purchaseSessionId);
      if (!sessions.has(key)) sessions.set(key, []);
      sessions.get(key).push(item.itemId);
    }
    item.purchaseSessionId = null;
    item.storeId = null;
  }
  for (const [_id, ids] of sessions) {
    await PurchaseSession.updateOne(
      { _id, householdId, status: { $in: OPEN_PURCHASE_SESSION_STATUSES } },
      [
        { $set: { itemIds: { $setDifference: ["$itemIds", ids] }, updatedByUserId: userId } },
        { $set: { status: { $cond: [{ $eq: [{ $size: "$itemIds" }, 0] }, "cancelled", "$status"] } } }
      ], { updatePipeline: true }
    );
  }
}

export async function markPurchaseSessionPendingConfirmation({ householdId, sessionId, userId }) {
  if (!sessionId) return null;
  return PurchaseSession.findOneAndUpdate(
    { _id: sessionId, householdId, status: { $in: OPEN_PURCHASE_SESSION_STATUSES } },
    { $set: { status: "pending_confirmation", promptedAt: new Date(), updatedByUserId: userId } },
    { returnDocument: "after" }
  );
}

export async function completePurchaseSession({ householdId, sessionId, userId, storeId = null, amount, receipt = {} }) {
  const session = await PurchaseSession.findOneAndUpdate(
    { _id: sessionId, householdId, status: { $in: OPEN_PURCHASE_SESSION_STATUSES } },
    { $set: { ...receipt, status: "completed", storeId: storeId || null, amount,
      completedAt: new Date(), completedByUserId: userId, updatedByUserId: userId } },
    { returnDocument: "after", runValidators: true }
  );
  if (!session) return null;
  await syncSessionStoreToShoppingItems(session._id, householdId, session.storeId || null);
  return session;
}

export async function updatePurchaseSessionStore({ householdId, sessionId, userId, storeId = null }) {
  if (!sessionId) return null;
  const session = await PurchaseSession.findOne({ _id: sessionId, householdId });
  if (!session) return null;

  session.storeId = storeId || null;
  session.updatedByUserId = userId || session.updatedByUserId || null;
  await session.save();
  await syncSessionStoreToShoppingItems(session._id, householdId, session.storeId || null);
  return session;
}

export async function getPendingPurchaseSessions(householdId, weekStart = null) {
  if (!householdId) return [];
  const filter = { householdId, status: { $in: OPEN_PURCHASE_SESSION_STATUSES } };
  if (weekStart) {
    const normalized = normalizeWeekStartKey(weekStart);
    if (normalized) filter.weekStart = new Date(`${normalized}T00:00:00.000Z`);
  }
  return PurchaseSession.find(filter)
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean();
}
