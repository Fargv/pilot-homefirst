import express from "express";
import visualOnboardingRoutes from "./visualOnboarding.js";
import mongoose from "mongoose";
import { requireAuth, requireDiod } from "../middleware.js";
import { getEffectiveHouseholdId, handleHouseholdError } from "../householdScope.js";
import { OnboardingChallenge } from "../models/OnboardingChallenge.js";
import { OnboardingSuggestion } from "../models/OnboardingSuggestion.js";
import { HouseholdOnboarding } from "../models/HouseholdOnboarding.js";
import {
  getOnboardingState,
  WELCOME_BITES,
  onboardingTotals,
  triggerOnboarding,
  resetOnboarding,
  assignOnboarding,
  removeOnboarding,
  setOnboardingStatus,
  initOnboarding
} from "../onboardingEngine.js";
import { checkAndGrantBetaPro } from "../betaProService.js";
import {
  getGuidedTourConfig,
  updateGuidedTourConfig,
  normalizeGuidedTour,
  startGuidedTour,
  progressGuidedTour,
  completeGuidedTour,
  skipGuidedTour,
  resendGuidedTour
} from "../guidedTourService.js";

const router = express.Router();

// Resumable state for the future visual setup flow. This is separate from the
// challenge onboarding and the guided tutorial below.
router.use("/visual", visualOnboardingRoutes);

// ─── User: get state ──────────────────────────────────────────────────────────

router.get("/state", requireAuth, async (req, res) => {
  try {
    const householdId = getEffectiveHouseholdId(req.user);
    const state = await getOnboardingState(householdId);
    return res.json({ ok: true, onboarding: state });
  } catch (err) {
    if (handleHouseholdError(res, err)) return;
    console.error("[onboarding] state", err.name, err.code);
    return res.status(500).json({ ok: false, error: "No se pudo cargar la guía de inicio." });
  }
});

// ─── User: trigger ────────────────────────────────────────────────────────────

router.post("/trigger", requireAuth, async (req, res) => {
  try {
    const { type } = req.body || {};
    if (!type) return res.status(400).json({ ok: false, error: "type requerido." });

    const householdId = getEffectiveHouseholdId(req.user);
    const result = await triggerOnboarding(householdId, type);
    const state = await getOnboardingState(householdId);

    // If onboarding just completed, run Beta Pro eligibility check (non-fatal).
    // This handles the case where weekly challenges were completed before onboarding finished.
    if (result?.allDone) {
      checkAndGrantBetaPro(householdId).catch((err) => {
        console.error("[onboarding] Beta Pro check after completion failed:", err.message);
      });
    }

    return res.json({ ok: true, event: result, onboarding: state });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── User: guided tutorial ────────────────────────────────────────────────────
// Tutorial state travels inside GET /state (guidedTour + guidedTourEnabled);
// these endpoints only persist transitions + stall telemetry. The tutorial
// grants NO bites — challenge onboarding is the only reward system.

router.post("/guided-tour/start", requireAuth, async (req, res) => {
  try {
    const householdId = getEffectiveHouseholdId(req.user);
    const tour = await startGuidedTour(householdId);
    return res.json({ ok: true, tour });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.post("/guided-tour/progress", requireAuth, async (req, res) => {
  try {
    const householdId = getEffectiveHouseholdId(req.user);
    const { stepIndex, currentStepId, completedStepId, skippedStepId, missingTarget } = req.body || {};
    const result = await progressGuidedTour(householdId, {
      stepIndex, currentStepId, completedStepId, skippedStepId, missingTarget
    });
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.post("/guided-tour/complete", requireAuth, async (req, res) => {
  try {
    const householdId = getEffectiveHouseholdId(req.user);
    const result = await completeGuidedTour(householdId);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.post("/guided-tour/skip", requireAuth, async (req, res) => {
  try {
    const householdId = getEffectiveHouseholdId(req.user);
    const { stalledStepId } = req.body || {};
    const tour = await skipGuidedTour(householdId, { stalledStepId });
    return res.json({ ok: true, tour });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: guided tour ───────────────────────────────────────────────────────

router.get("/admin/guided-tour/config", requireAuth, requireDiod, async (req, res) => {
  try {
    const config = await getGuidedTourConfig();
    return res.json({ ok: true, config });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.put("/admin/guided-tour/config", requireAuth, requireDiod, async (req, res) => {
  try {
    const { enabled, version } = req.body || {};
    const config = await updateGuidedTourConfig({ enabled, version }, req.kitchenUser?._id);
    return res.json({ ok: true, config });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.get("/admin/households/:householdId/guided-tour", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    const record = await HouseholdOnboarding.findOne({ householdId: req.params.householdId })
      .select("guidedTour").lean();
    return res.json({ ok: true, tour: normalizeGuidedTour(record?.guidedTour) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.post("/admin/households/:householdId/guided-tour/resend", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    const result = await resendGuidedTour(req.params.householdId);
    return res.json({
      ok: true,
      ...result,
      warning: result.enabled ? null : "El tour está desactivado globalmente: no se lanzará hasta activarlo."
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── User: get suggestions ────────────────────────────────────────────────────

router.get("/suggestions", requireAuth, async (req, res) => {
  try {
    const { type } = req.query;
    if (!type || !["ingredient", "dish"].includes(type)) {
      return res.status(400).json({ ok: false, error: "type debe ser ingredient o dish." });
    }
    const suggestions = await OnboardingSuggestion.find({ type, active: true })
      .sort({ order: 1, createdAt: 1 })
      .select("text")
      .lean();
    return res.json({ ok: true, suggestions: suggestions.map((s) => ({ id: s._id, text: s.text })) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: list challenges ───────────────────────────────────────────────────

router.get("/admin/challenges", requireAuth, requireDiod, async (req, res) => {
  try {
    const challenges = await OnboardingChallenge.find().sort({ order: 1 }).lean();
    return res.json({ ok: true, challenges });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: update challenge ──────────────────────────────────────────────────

router.put("/admin/challenges/:id", requireAuth, requireDiod, async (req, res) => {
  try {
    const { title, description, howTo, rewardBites, order, phase, phaseLabel, active } = req.body;
    const challenge = await OnboardingChallenge.findById(req.params.id);
    if (!challenge) return res.status(404).json({ ok: false, error: "Challenge no encontrado." });

    if (title !== undefined) challenge.title = String(title).trim();
    if (description !== undefined) challenge.description = String(description).trim();
    if (howTo !== undefined) challenge.howTo = String(howTo).trim();
    if (rewardBites !== undefined) {
      const v = Number(rewardBites);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ ok: false, error: "rewardBites inválido." });
      challenge.rewardBites = v;
    }
    if (order !== undefined) challenge.order = Number(order);
    if (phase !== undefined) challenge.phase = Number(phase);
    if (phaseLabel !== undefined) challenge.phaseLabel = String(phaseLabel).trim();
    if (active !== undefined) challenge.active = Boolean(active);

    await challenge.save();
    return res.json({ ok: true, challenge: challenge.toObject() });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: suggestions CRUD ──────────────────────────────────────────────────

router.get("/admin/suggestions", requireAuth, requireDiod, async (req, res) => {
  try {
    const { type } = req.query;
    const filter = type ? { type } : {};
    const suggestions = await OnboardingSuggestion.find(filter).sort({ type: 1, order: 1 }).lean();
    return res.json({ ok: true, suggestions });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.post("/admin/suggestions", requireAuth, requireDiod, async (req, res) => {
  try {
    const { type, text, order } = req.body || {};
    if (!type || !["ingredient", "dish"].includes(type)) {
      return res.status(400).json({ ok: false, error: "type debe ser ingredient o dish." });
    }
    if (!text?.trim()) return res.status(400).json({ ok: false, error: "text requerido." });

    const count = await OnboardingSuggestion.countDocuments({ type });
    const suggestion = await OnboardingSuggestion.create({
      type,
      text: String(text).trim(),
      active: true,
      order: order ?? count
    });
    return res.json({ ok: true, suggestion });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.put("/admin/suggestions/:id", requireAuth, requireDiod, async (req, res) => {
  try {
    const suggestion = await OnboardingSuggestion.findById(req.params.id);
    if (!suggestion) return res.status(404).json({ ok: false, error: "Sugerencia no encontrada." });

    const { text, active, order } = req.body || {};
    if (text !== undefined) suggestion.text = String(text).trim();
    if (active !== undefined) suggestion.active = Boolean(active);
    if (order !== undefined) suggestion.order = Number(order);

    await suggestion.save();
    return res.json({ ok: true, suggestion: suggestion.toObject() });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete("/admin/suggestions/:id", requireAuth, requireDiod, async (req, res) => {
  try {
    await OnboardingSuggestion.findByIdAndDelete(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: list household states ────────────────────────────────────────────

router.get("/admin/households", requireAuth, requireDiod, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit || "50", 10), 200);
    const records = await HouseholdOnboarding.find()
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean();

    return res.json({ ok: true, records });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: get household onboarding state ────────────────────────────────────

router.get("/admin/households/:householdId", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    const state = await getOnboardingState(req.params.householdId);
    return res.json({ ok: true, onboarding: state });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: reset household onboarding ───────────────────────────────────────

router.post("/admin/households/:householdId/reset", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    const { reason } = req.body || {};
    await resetOnboarding(req.params.householdId, req.kitchenUser._id, reason || "");
    const state = await getOnboardingState(req.params.householdId);
    return res.json({ ok: true, onboarding: state });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: assign onboarding (fresh init) ────────────────────────────────────

router.post("/admin/households/:householdId/assign", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    await assignOnboarding(req.params.householdId);
    const state = await getOnboardingState(req.params.householdId);
    return res.json({ ok: true, onboarding: state });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: remove onboarding ─────────────────────────────────────────────────

router.post("/admin/households/:householdId/remove", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    await removeOnboarding(req.params.householdId);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: set household onboarding status ───────────────────────────────────

router.post("/admin/households/:householdId/status", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    const { status } = req.body || {};
    if (!status) return res.status(400).json({ ok: false, error: "status requerido." });
    await setOnboardingStatus(req.params.householdId, status);
    const state = await getOnboardingState(req.params.householdId);
    return res.json({ ok: true, onboarding: state });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: init onboarding for household ────────────────────────────────────

router.post("/admin/households/:householdId/init", requireAuth, requireDiod, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.householdId)) {
      return res.status(400).json({ ok: false, error: "householdId inválido." });
    }
    await initOnboarding(req.params.householdId);
    const state = await getOnboardingState(req.params.householdId);
    return res.json({ ok: true, onboarding: state });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Admin: analytics ────────────────────────────────────────────────────────

router.get("/admin/analytics", requireAuth, requireDiod, async (req, res) => {
  try {
    const [total, byStatus, avgBites] = await Promise.all([
      HouseholdOnboarding.countDocuments(),
      HouseholdOnboarding.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } }
      ]),
      HouseholdOnboarding.aggregate([
        { $group: { _id: null, avg: { $avg: "$totalBitesEarned" }, max: { $max: "$totalBitesEarned" } } }
      ])
    ]);

    const challengeCounts = await HouseholdOnboarding.aggregate([
      { $unwind: "$completedChallenges" },
      { $group: { _id: "$completedChallenges.challengeKey", count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    const challenges = await OnboardingChallenge.find({ active: true }).sort({ order: 1 }).lean();
    const { totalRewardBites, totalBitesAvailable } = onboardingTotals(challenges);

    return res.json({
      ok: true,
      analytics: {
        total,
        byStatus: Object.fromEntries(byStatus.map((x) => [x._id, x.count])),
        avgBitesEarned: avgBites[0]?.avg ?? 0,
        maxBitesEarned: avgBites[0]?.max ?? 0,
        challengeCompletions: challengeCounts,
        totalRewardBites,
        totalBitesAvailable,
        defaultBitesAvailable: onboardingTotals().totalBitesAvailable,
        welcomeBites: WELCOME_BITES
      }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

export default router;
