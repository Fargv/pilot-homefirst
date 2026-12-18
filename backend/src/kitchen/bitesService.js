import crypto from "node:crypto";
import { Household } from "./models/Household.js";
import { BitesTransaction } from "./models/BitesTransaction.js";
import { BitesConfig } from "./models/BitesConfig.js";
import { normalizeSubscriptionPlan } from "./subscriptionService.js";
import { buildPurchaseIdempotencyKey } from "./purchaseIdentityCore.js";

// Economy: 100 Bites = 1.99 EUR (see bitesConstants.js)
const DEFAULT_MONTHLY_GRANT = { basic: 100, pro: 300, premium: 1000 };
const DEFAULT_MAX_CARRY_OVER = { basic: 500, pro: 1000, premium: 5000 };

// baseBitePrice represents the price for 100 Bites (1.99 EUR = 100 Bites)
const DEFAULT_BASE_BITE_PRICE = 1.99;

function transactionIdFor(idempotencyKey) {
  return crypto.createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 24);
}

function findOperationClaim(household, key) {
  return (household?.bitesOperationClaims || []).find((claim) => claim.key === key);
}

async function ensureOperationTransaction({ household, claim, type, reason, metadata = {}, createdBy = null }) {
  const idempotencyKey = claim.key;
  const transactionMetadata = {
    ...metadata,
    idempotencyKey,
    requestedAmount: claim.requestedAmount,
    actualAmount: claim.actualAmount,
    freeAmount: claim.freeAmount,
    purchasedAmount: claim.purchasedAmount
  };
  try {
    return await BitesTransaction.findOneAndUpdate(
      { _id: transactionIdFor(idempotencyKey), "metadata.idempotencyKey": idempotencyKey },
      {
        $setOnInsert: {
          _id: transactionIdFor(idempotencyKey),
          householdId: household._id,
          type,
          amount: claim.operation === "spend" ? -claim.actualAmount : claim.actualAmount,
          balanceAfterFree: claim.balanceAfterFree,
          balanceAfterPurchased: claim.balanceAfterPurchased,
          reason,
          createdBy: createdBy || null,
          metadata: transactionMetadata
        }
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (Number(error?.code) !== 11000) throw error;
    return BitesTransaction.findOne({ "metadata.idempotencyKey": idempotencyKey });
  }
}

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

const DEFAULT_BUNDLES = [
  { name: "Starter", bitesAmount: 500, price: 8.95, discountPercent: 10, badge: "", highlighted: false, active: true, sortOrder: 1 },
  { name: "Popular", bitesAmount: 1500, price: 22.38, discountPercent: 25, badge: "Popular", highlighted: true, active: true, sortOrder: 2 },
  { name: "Premium", bitesAmount: 4000, price: 47.76, discountPercent: 40, badge: "", highlighted: false, active: true, sortOrder: 3 },
  { name: "Mega", bitesAmount: 10000, price: 79.60, discountPercent: 60, badge: "Mejor valor", highlighted: false, active: true, sortOrder: 4 }
];

export async function getBitesConfig() {
  let config = await BitesConfig.findOne({ key: "bitesEconomy" });
  if (!config) {
    config = await BitesConfig.create({
      key: "bitesEconomy",
      monthlyGrantByPlan: { ...DEFAULT_MONTHLY_GRANT },
      maxFreeCarryOverByPlan: { ...DEFAULT_MAX_CARRY_OVER },
      baseBitePrice: DEFAULT_BASE_BITE_PRICE,
      bundles: DEFAULT_BUNDLES
    });
  }
  return config.toObject ? config.toObject() : config;
}

export function getMonthlyGrant(config, plan) {
  const normalized = normalizeSubscriptionPlan(plan);
  return config.monthlyGrantByPlan?.[normalized] ?? DEFAULT_MONTHLY_GRANT[normalized] ?? 0;
}

export function getMaxCarryOver(config, plan) {
  const normalized = normalizeSubscriptionPlan(plan);
  return config.maxFreeCarryOverByPlan?.[normalized] ?? DEFAULT_MAX_CARRY_OVER[normalized] ?? 0;
}

export function getWalletFromHousehold(household) {
  const free = household.freeBitesBalance ?? 0;
  const purchased = household.purchasedBitesBalance ?? 0;
  return {
    freeBitesBalance: free,
    purchasedBitesBalance: purchased,
    totalBites: free + purchased,
    totalBitesSpent: household.totalBitesSpent ?? 0,
    lastMonthlyBitesGrantAt: household.lastMonthlyBitesGrantAt ?? null
  };
}

export function daysUntilNextGrant() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return Math.max(1, Math.ceil((next - now) / (1000 * 60 * 60 * 24)));
}

export async function grantMonthlyBites(householdId, adminUserId = null) {
  const household = await Household.findById(householdId).lean();
  if (!household) throw Object.assign(new Error("Hogar no encontrado."), { statusCode: 404 });

  const config = await getBitesConfig();
  const plan = normalizeSubscriptionPlan(household.subscriptionPlan);
  const grantAmount = getMonthlyGrant(config, plan);
  const maxCarryOver = getMaxCarryOver(config, plan);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const idempotencyKey = `monthly:${householdId}:${monthKey(now)}`;
  const existingClaim = findOperationClaim(household, idempotencyKey);
  if (existingClaim) {
    const transaction = await ensureOperationTransaction({
      household,
      claim: existingClaim,
      type: "monthly_grant",
      reason: `Recarga mensual del plan ${plan}`,
      metadata: { plan, grantAmount, maxCarryOver, recovered: true },
      createdBy: adminUserId
    });
    const latest = await Household.findById(household._id).lean();
    return {
      skipped: true,
      reason: "already_granted_this_month",
      transaction: { id: transaction?._id },
      wallet: getWalletFromHousehold(latest || household)
    };
  }

  const updated = await Household.findOneAndUpdate(
    {
      _id: household._id,
      "bitesOperationClaims.key": { $ne: idempotencyKey },
      $or: [
        { lastMonthlyBitesGrantAt: null },
        { lastMonthlyBitesGrantAt: { $exists: false } },
        { lastMonthlyBitesGrantAt: { $lt: monthStart } }
      ]
    },
    [
      {
        $set: {
          __currentFree: { $ifNull: ["$freeBitesBalance", 0] },
          __currentPurchased: { $ifNull: ["$purchasedBitesBalance", 0] }
        }
      },
      {
        $set: {
          __actualGranted: {
            $min: [grantAmount, { $max: [0, { $subtract: [maxCarryOver, "$__currentFree"] }] }]
          }
        }
      },
      {
        $set: {
          freeBitesBalance: { $add: ["$__currentFree", "$__actualGranted"] },
          lastMonthlyBitesGrantAt: now,
          bitesOperationClaims: {
            $concatArrays: [
              { $ifNull: ["$bitesOperationClaims", []] },
              [{
                key: idempotencyKey,
                operation: "monthly_grant",
                requestedAmount: grantAmount,
                actualAmount: "$__actualGranted",
                freeAmount: "$__actualGranted",
                purchasedAmount: 0,
                balanceAfterFree: { $add: ["$__currentFree", "$__actualGranted"] },
                balanceAfterPurchased: "$__currentPurchased"
              }]
            ]
          }
        }
      },
      { $unset: ["__currentFree", "__currentPurchased", "__actualGranted"] }
    ],
    { returnDocument: "after", lean: true }
  );

  if (!updated) {
    const current = await Household.findById(household._id).lean();
    const claim = findOperationClaim(current, idempotencyKey);
    if (claim) {
      const transaction = await ensureOperationTransaction({
        household: current || household,
        claim,
        type: "monthly_grant",
        reason: `Recarga mensual del plan ${plan}`,
        metadata: { plan, grantAmount, maxCarryOver, recovered: true },
        createdBy: adminUserId
      });
      return {
        skipped: true,
        reason: "already_granted_this_month",
        transaction: { id: transaction?._id },
        wallet: getWalletFromHousehold(current || household)
      };
    }
    return { skipped: true, reason: "already_granted_this_month", wallet: getWalletFromHousehold(current || household) };
  }

  const claim = findOperationClaim(updated, idempotencyKey);
  const transaction = await ensureOperationTransaction({
    household: updated,
    claim,
    type: "monthly_grant",
    reason: `Recarga mensual del plan ${plan}`,
    metadata: { plan, grantAmount, maxCarryOver },
    createdBy: adminUserId
  });

  return {
    skipped: false,
    granted: grantAmount,
    actualGranted: claim.actualAmount,
    capped: claim.actualAmount < grantAmount,
    transaction: { id: transaction?._id },
    wallet: getWalletFromHousehold(updated)
  };
}

export async function spendBites(householdId, amount, reason, metadata = {}) {
  const spendAmount = Number(amount);
  if (!Number.isInteger(spendAmount) || spendAmount < 1) {
    throw Object.assign(new Error("amount debe ser un entero positivo."), { statusCode: 400 });
  }

  const idempotencyKey = metadata?.idempotencyKey
    || `spend:${householdId}:${crypto.randomUUID()}`;

  const updated = await Household.findOneAndUpdate(
    {
      _id: householdId,
      "bitesOperationClaims.key": { $ne: idempotencyKey },
      $expr: {
        $gte: [
          { $add: [{ $ifNull: ["$freeBitesBalance", 0] }, { $ifNull: ["$purchasedBitesBalance", 0] }] },
          spendAmount
        ]
      }
    },
    [
      {
        $set: {
          __freeBefore: { $ifNull: ["$freeBitesBalance", 0] },
          __purchasedBefore: { $ifNull: ["$purchasedBitesBalance", 0] },
          __freeToSpend: { $min: [{ $ifNull: ["$freeBitesBalance", 0] }, spendAmount] }
        }
      },
      {
        $set: {
          __purchasedToSpend: { $subtract: [spendAmount, "$__freeToSpend"] }
        }
      },
      {
        $set: {
          freeBitesBalance: { $subtract: [{ $ifNull: ["$freeBitesBalance", 0] }, "$__freeToSpend"] },
          purchasedBitesBalance: { $subtract: [{ $ifNull: ["$purchasedBitesBalance", 0] }, "$__purchasedToSpend"] },
          totalBitesSpent: { $add: [{ $ifNull: ["$totalBitesSpent", 0] }, spendAmount] },
          bitesOperationClaims: {
            $concatArrays: [
              { $ifNull: ["$bitesOperationClaims", []] },
              [{
                key: idempotencyKey,
                operation: "spend",
                requestedAmount: spendAmount,
                actualAmount: spendAmount,
                freeAmount: "$__freeToSpend",
                purchasedAmount: "$__purchasedToSpend",
                balanceAfterFree: { $subtract: ["$__freeBefore", "$__freeToSpend"] },
                balanceAfterPurchased: { $subtract: ["$__purchasedBefore", "$__purchasedToSpend"] }
              }]
            ]
          }
        }
      },
      { $unset: ["__freeBefore", "__purchasedBefore", "__freeToSpend", "__purchasedToSpend"] }
    ],
    { returnDocument: "after", lean: true }
  );

  if (!updated) {
    const current = await Household.findById(householdId).lean();
    if (!current) throw Object.assign(new Error("Hogar no encontrado."), { statusCode: 404 });
    const claim = findOperationClaim(current, idempotencyKey);
    if (!claim) {
      throw Object.assign(new Error("No tienes Bites suficientes."), { statusCode: 402, code: "INSUFFICIENT_BITES" });
    }
    const transaction = await ensureOperationTransaction({
      household: current,
      claim,
      type: "pack_unlock",
      reason,
      metadata
    });
    return {
      skipped: true,
      wallet: getWalletFromHousehold(current),
      transaction: { id: transaction?._id }
    };
  }

  const claim = findOperationClaim(updated, idempotencyKey);
  const transaction = await ensureOperationTransaction({
    household: updated,
    claim,
    type: "pack_unlock",
    reason,
    metadata: { ...metadata, idempotencyKey }
  });

  return {
    wallet: getWalletFromHousehold(updated),
    transaction: { id: transaction._id }
  };
}

export async function grantPurchasedBites(householdId, amount, reason, metadata = {}) {
  if (!Number.isInteger(Number(amount)) || Number(amount) < 1) {
    throw Object.assign(new Error("amount debe ser un entero positivo."), { statusCode: 400 });
  }

  const numericAmount = Number(amount);
  const household = await Household.findById(householdId).lean();
  if (!household) throw Object.assign(new Error("Hogar no encontrado."), { statusCode: 404 });

  const purchaseAttemptId = String(metadata.purchaseAttemptId).trim();
  const idempotencyKey = buildPurchaseIdempotencyKey(metadata);
  const existingPurchase = await BitesTransaction.findOne({ "metadata.purchaseAttemptId": purchaseAttemptId });
  if (existingPurchase) {
    return { skipped: true, wallet: getWalletFromHousehold(household), transaction: { id: existingPurchase._id } };
  }
  const existingClaim = findOperationClaim(household, idempotencyKey);
  if (existingClaim) {
    const transaction = await ensureOperationTransaction({
      household,
      claim: existingClaim,
      type: "purchase",
      reason,
      metadata: { ...metadata, idempotencyKey }
    });
    const latest = await Household.findById(household._id).lean();
    return { skipped: true, wallet: getWalletFromHousehold(latest || household), transaction: { id: transaction?._id } };
  }

  const updated = await Household.findOneAndUpdate(
    { _id: household._id, "bitesOperationClaims.key": { $ne: idempotencyKey } },
    [
      {
        $set: {
          __freeBefore: { $ifNull: ["$freeBitesBalance", 0] },
          __purchasedBefore: { $ifNull: ["$purchasedBitesBalance", 0] }
        }
      },
      {
        $set: {
          purchasedBitesBalance: { $add: ["$__purchasedBefore", numericAmount] },
          bitesOperationClaims: {
            $concatArrays: [
              { $ifNull: ["$bitesOperationClaims", []] },
              [{
                key: idempotencyKey,
                operation: "purchase",
                requestedAmount: numericAmount,
                actualAmount: numericAmount,
                freeAmount: 0,
                purchasedAmount: numericAmount,
                balanceAfterFree: "$__freeBefore",
                balanceAfterPurchased: { $add: ["$__purchasedBefore", numericAmount] }
              }]
            ]
          }
        }
      },
      { $unset: ["__freeBefore", "__purchasedBefore"] }
    ],
    { returnDocument: "after", lean: true }
  );
  if (!updated) {
    const current = await Household.findById(householdId).lean();
    if (!current) throw Object.assign(new Error("Hogar no encontrado."), { statusCode: 404 });
    const claim = findOperationClaim(current, idempotencyKey);
    if (!claim) throw new Error("No se pudo reclamar la compra de Bites de forma idempotente.");
    const transaction = await ensureOperationTransaction({
      household: current,
      claim,
      type: "purchase",
      reason,
      metadata: { ...metadata, idempotencyKey }
    });
    return { skipped: true, wallet: getWalletFromHousehold(current), transaction: { id: transaction?._id } };
  }

  const claim = findOperationClaim(updated, idempotencyKey);
  const transaction = await ensureOperationTransaction({
    household: updated,
    claim,
    type: "purchase",
    reason,
    metadata: { ...metadata, idempotencyKey }
  });

  return {
    wallet: getWalletFromHousehold(updated),
    transaction: { id: transaction._id }
  };
}

export function effectiveAdjustment(balance, amount, ceiling = Infinity) {
  return amount > 0 ? Math.min(amount, Math.max(0, ceiling - balance)) : -Math.min(balance, -amount) || 0;
}

export async function adminGrantBites(householdId, amount, bucket, reason, adminUserId, requestId = crypto.randomUUID()) {
  if (!["free", "purchased"].includes(bucket) || !Number.isSafeInteger(amount) || !amount ||
      typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(requestId)) {
    throw Object.assign(new Error("Revisa el tipo de saldo y la cantidad entera de Bites."), { statusCode: 400 });
  }
  const key = `admin:${householdId}:${adminUserId}:${requestId}`;
  const config = await getBitesConfig();
  // Keep the receipt and balance in one transaction. Retry write conflicts with a fresh balance.
  return Household.db.transaction(async session => {
    const household = await Household.findById(householdId).session(session).lean();
    if (!household) throw Object.assign(new Error("Hogar no encontrado."), { statusCode: 404 });
    const existing = await BitesTransaction.findById(transactionIdFor(key)).session(session);
    if (existing) {
      if (existing.metadata?.requestedAmount !== amount || existing.metadata.bucket !== bucket || existing.reason !== reason)
        throw Object.assign(new Error("Esta operación ya se usó para otro ajuste."), { statusCode: 409 });
      return { wallet: getWalletFromHousehold(household), transaction: { id: existing._id }, applied: existing.amount };
    }
    const field = bucket === "free" ? "freeBitesBalance" : "purchasedBitesBalance";
    const limit = bucket === "free" ? getMaxCarryOver(config, household.subscriptionPlan) : Infinity;
    const applied = effectiveAdjustment(household[field] ?? 0, amount, limit);
    if (!Number.isSafeInteger((household[field] ?? 0) + applied))
      throw Object.assign(new Error("La cantidad supera el límite."), { statusCode: 400 });
    const updated = await Household.findByIdAndUpdate(householdId,
      { $inc: { [field]: applied, totalBitesSpent: Math.max(0, -applied) } },
      { session, returnDocument: "after" }).lean();
    const wallet = getWalletFromHousehold(updated);
    const [receipt] = await BitesTransaction.create([{
      _id: transactionIdFor(key), householdId, type: amount > 0 ? "admin_grant" : "admin_remove",
      amount: applied, balanceAfterFree: wallet.freeBitesBalance, balanceAfterPurchased: wallet.purchasedBitesBalance,
      reason, createdBy: adminUserId, metadata: { idempotencyKey: key, bucket, requestedAmount: amount, actualAmount: applied }
    }], { session });
    return { wallet, transaction: { id: receipt._id }, applied };
  });
}
