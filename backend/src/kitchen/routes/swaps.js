import express from "express";
import mongoose from "mongoose";
import { KitchenSwap } from "../models/KitchenSwap.js";
import { KitchenUser } from "../models/KitchenUser.js";
import { KitchenWeekPlan } from "../models/KitchenWeekPlan.js";
import { KitchenAuditLog } from "../models/KitchenAuditLog.js";
import { requireAuth, requireRole } from "../middleware.js";
import { getWeekStart, isSameDay } from "../utils/dates.js";
import { getEffectiveHouseholdId, handleHouseholdError } from "../householdScope.js";
import { notifyCookAssignments } from "../assignmentPushService.js";

const router = express.Router();
const canManage = user => user.globalRole === "diod" || ["admin", "owner"].includes(user.role);
const same = (a, b) => String(a) === String(b);

class SwapError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function handleError(res, error) {
  if (handleHouseholdError(res, error)) return;
  if (error instanceof SwapError) return res.status(error.status).json({ ok: false, error: error.message });
  console.error("[swaps]", error.name, error.code);
  return res.status(500).json({ ok: false, error: "No se pudo completar la operación. Actualiza los turnos antes de volver a intentarlo." });
}

function calendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.000)?Z)?$/.test(value)
      || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value.slice(0, 10)) {
    throw new SwapError(400, "Revisa las fechas del cambio.");
  }
  return new Date(value);
}

// Existing requests identify dates only. Never infer dinner from array order.
async function assignedTurns(swap, session) {
  const { householdId, weekStart, fromUserId, toUserId, fromDate, toDate } = swap;
  if (same(fromUserId, toUserId) || isSameDay(fromDate, toDate)
      || ![fromDate, toDate].every(date => isSameDay(getWeekStart(date), weekStart))) {
    throw new SwapError(400, "Elige dos personas y dos días distintos de la misma semana.");
  }
  const members = await KitchenUser.countDocuments({
    householdId, _id: { $in: [fromUserId, toUserId] }, active: { $ne: false },
    canCook: { $ne: false }, hasLogin: { $ne: false }, type: { $ne: "placeholder" }, isPlaceholder: { $ne: true }
  }).session(session);
  if (members !== 2) throw new SwapError(400, "Elige miembros activos del hogar que puedan cocinar y responder.");
  const plan = await KitchenWeekPlan.findOne({ householdId, weekStart }).session(session);
  const turn = (date, id) => {
    const matches = plan?.days.filter(day => day.mealType === "lunch" && isSameDay(day.date, date));
    if (matches?.length !== 1 || !same(matches[0].cookUserId, id)) {
      throw new SwapError(409, "Los turnos ya no coinciden con la planificación. Revisa la semana.");
    }
    return matches[0];
  };
  return { plan, from: turn(fromDate, fromUserId), to: turn(toDate, toUserId) };
}

async function audit(swap, actorUserId, action, session) {
  await KitchenAuditLog.create([{ householdId: swap.householdId, actorUserId, action, data: { swapId: swap._id } }], { session });
}

router.post("/", requireAuth, async (req, res) => {
  try {
    const { weekStart, toUserId, fromDate, toDate } = req.body || {};
    const householdId = getEffectiveHouseholdId(req.user);
    if (!mongoose.isObjectIdOrHexString(toUserId)) throw new SwapError(400, "Elige un miembro del hogar.");
    const request = {
      householdId, weekStart: getWeekStart(calendarDate(weekStart)),
      fromUserId: req.kitchenUser._id, toUserId, fromDate: calendarDate(fromDate), toDate: calendarDate(toDate)
    };
    const swap = await mongoose.connection.transaction(async session => {
      const { plan } = await assignedTurns(request, session);
      // Serialize competing submissions on the same plan without rewriting its days.
      await KitchenWeekPlan.updateOne({ _id: plan._id, householdId }, { $inc: { __v: 1 } }, { session, timestamps: false });
      if (await KitchenSwap.exists({ ...request, status: "pending" }).session(session)) {
        throw new SwapError(409, "Ya hay una solicitud pendiente para estos turnos.");
      }
      const [created] = await KitchenSwap.create([request], { session });
      await audit(created, req.kitchenUser._id, "swap_requested", session);
      return created;
    });
    res.status(201).json({ ok: true, swap });
  } catch (error) {
    handleError(res, error);
  }
});

router.get("/", requireAuth, async (req, res) => {
  try {
    const householdId = getEffectiveHouseholdId(req.user);
    const actor = req.kitchenUser;
    const access = canManage(actor) ? {} : { $or: [{ fromUserId: actor._id }, { toUserId: actor._id }] };
    const swaps = await KitchenSwap.find({ householdId, ...access }).sort({ createdAt: -1 }).lean();
    res.json({ ok: true, swaps });
  } catch (error) {
    handleError(res, error);
  }
});

function resolveSwap(accept) {
  return async (req, res) => {
    try {
      const householdId = getEffectiveHouseholdId(req.user);
      const actor = req.kitchenUser;
      const { swap, assignments } = await mongoose.connection.transaction(async session => {
        const swap = mongoose.isObjectIdOrHexString(req.params.id)
          && await KitchenSwap.findOne({ _id: req.params.id, householdId }).session(session);
        if (!swap) throw new SwapError(404, "Cambio no encontrado.");
        if (!canManage(actor) && !same(swap.toUserId, actor._id)) throw new SwapError(403, "No puedes responder a este cambio.");
        if (swap.status !== "pending") throw new SwapError(409, "El cambio ya se resolvió.");
        const assignments = [];
        if (accept) {
          const { plan, from, to } = await assignedTurns(swap, session);
          assignments.push({ previousCookUserId: from.cookUserId, day: from }, { previousCookUserId: to.cookUserId, day: to });
          [from.cookUserId, to.cookUserId] = [to.cookUserId, from.cookUserId];
          await plan.save({ session });
        }
        swap.status = accept ? "accepted" : "rejected";
        swap.resolvedAt = new Date();
        await swap.save({ session });
        await audit(swap, actor._id, accept ? "swap_applied" : "swap_rejected", session);
        return { swap, assignments };
      });
      res.json({ ok: true, swap });
      if (assignments.length) {
        notifyCookAssignments({ effectiveHouseholdId: householdId, context: "swap-apply", assignments })
          .catch(error => console.error("[swaps] push", error.name));
      }
    } catch (error) {
      handleError(res, error);
    }
  };
}

router.post("/:id/accept", requireAuth, resolveSwap(true));
router.post("/:id/reject", requireAuth, resolveSwap(false));
router.post("/:id/force", requireAuth, requireRole("admin"), resolveSwap(true));

export default router;
