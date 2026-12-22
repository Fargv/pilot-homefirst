import { clearSnapshot } from "./leftovers.js";
import { KitchenWeekPlan } from "./models/KitchenWeekPlan.js";
import { KitchenUser } from "./models/KitchenUser.js";
import { Household } from "./models/Household.js";
import { buildScopedFilter } from "./householdScope.js";
import { formatDateISO, getWeekStart, getWeekDate } from "./utils/dates.js";
import { getScheduledWeekDates, isRemovedPlanSlot } from "./weeklySchedule.js";

function isActiveMember(member) {
  return member?.active !== false;
}

function buildDefaultAttendeeIds(members = []) {
  return members
    .filter((member) => isActiveMember(member))
    .map((member) => String(member._id))
    .filter(Boolean);
}

function getMemberDinnerActive(member) {
  return member?.dinnerActive !== false;
}

function buildDefaultDays(weekStartDate, attendeeIds = [], mealType = "lunch", scheduledDays) {
  const isDinner = mealType === "dinner";
  return getScheduledWeekDates(weekStartDate, scheduledDays).map((date) => ({
    date,
    mealType,
    attendeeIds: [...attendeeIds],
    extraGuests: 0,
    attendeeCount: attendeeIds.length,
    cookTiming: "previous_day",
    servings: attendeeIds.length,
    includeMainIngredients: !isDinner,
    includeSideIngredients: !isDinner,
    ingredientOverrides: []
  }));
}

function resetDayPlanning(day, attendeeIds = [], dinnerIncludeInShopping = false) {
  const isDinner = day.mealType === "dinner";
  day.cookUserId = null;
  day.attendeeIds = [...attendeeIds];
  day.extraGuests = 0;
  day.attendeeCount = attendeeIds.length;
  day.cookTiming = isDinner ? "same_day" : "previous_day";
  day.servings = attendeeIds.length;
  day.mainDishId = null;
  day.includeMainIngredients = isDinner ? dinnerIncludeInShopping : true;
  day.sideDishId = null;
  day.includeSideIngredients = isDinner ? dinnerIncludeInShopping : true;
  clearSnapshot(day);
  day.isLeftovers = false;
  day.leftoversSourceDate = null;
  day.leftoversSourceMealType = null;
  day.leftoversSourceDishId = null;
  day.leftoversSourceDishName = null;
  day.ingredientOverrides = [];
  day.baseIngredientExclusions = [];
  return day;
}

export function resetScheduledMealSlots(
  plan,
  mealType,
  scheduledDates,
  attendeeIds = [],
  { dinnerIncludeInShopping = false } = {}
) {
  const existingByDate = new Map(
    (plan.days || [])
      .filter((day) => day.mealType === mealType && day.date)
      .map((day) => [formatDateISO(new Date(day.date)), day])
  );

  for (const date of scheduledDates) {
    const dateKey = formatDateISO(date);
    const existingDay = existingByDate.get(dateKey);
    if (existingDay) {
      resetDayPlanning(existingDay, attendeeIds, dinnerIncludeInShopping);
      continue;
    }
    if (isRemovedPlanSlot(plan, date, mealType)) continue;
    const [slot] = buildDefaultDays(getWeekStart(date), attendeeIds, mealType, [
      ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][date.getUTCDay()]
    ]);
    if (mealType === "dinner") {
      slot.includeMainIngredients = dinnerIncludeInShopping;
      slot.includeSideIngredients = dinnerIncludeInShopping;
    }
    plan.days.push(slot);
  }

  // Reset applies to the scheduled slots. Manually added slots outside the
  // household agenda keep their dishes, attendees, and assignments intact.
  return plan;
}

function isDuplicateKeyError(error) {
  return error?.code === 11000;
}

function hasWeekendContent(day) {
  return Boolean(day.mainDishId || day.sideDishId || day.isLeftovers || day.cookUserId ||
    day.attendanceEdited || day.extraGuests || day.ingredientOverrides?.length ||
    day.baseIngredientExclusions?.length || day.leftoverSources?.length || day.leftoverText);
}

async function reconcileDefaultWeekends(plan, householdId, household = null) {
  household ??= await Household.findById(householdId)
    .select("weekendsEnabledByDefault dinnersEnabled dinnersIncludeInShopping").lean();
  if (!household?.weekendsEnabledByDefault) {
    const emptyDays = plan.days.filter(day => day.defaultWeekend && !hasWeekendContent(day));
    if (emptyDays.length) {
      for (const day of emptyDays) {
        await KitchenWeekPlan.updateOne(buildScopedFilter(householdId, { _id: plan._id }), {
          $pull: { days: {
            date: day.date, mealType: day.mealType, defaultWeekend: true,
            mainDishId: null, sideDishId: null, cookUserId: null,
            isLeftovers: { $ne: true }, attendanceEdited: { $ne: true },
            extraGuests: { $in: [0, null] },
            ingredientOverrides: { $in: [[], null] },
            baseIngredientExclusions: { $in: [[], null] },
            leftoverSources: { $in: [[], null] }, leftoverText: { $in: ["", null] }
          } }
        });
      }
      return KitchenWeekPlan.findOne(buildScopedFilter(householdId, { _id: plan._id }));
    }
    return plan;
  }
  const members = await KitchenUser.find(buildScopedFilter(householdId, {}))
    .select("_id active dinnerActive").lean();
  let changed = false;
  for (const mealType of household.dinnersEnabled ? ["lunch", "dinner"] : ["lunch"]) {
    const attendeeIds = buildDefaultAttendeeIds(members.filter(member => mealType !== "dinner" || getMemberDinnerActive(member)));
    for (const offset of [5, 6]) {
      const date = getWeekDate(plan.weekStart, offset);
      if (isRemovedPlanSlot(plan, date, mealType) || plan.days.some(day =>
        day.mealType === mealType && formatDateISO(day.date) === formatDateISO(date))) continue;
      const [day] = buildDefaultDays(plan.weekStart, attendeeIds, mealType, [offset === 5 ? "sat" : "sun"]);
      day.defaultWeekend = true;
      if (mealType === "dinner") {
        day.cookTiming = "same_day";
        day.includeMainIngredients = day.includeSideIngredients = Boolean(household.dinnersIncludeInShopping);
      }
      await KitchenWeekPlan.updateOne(buildScopedFilter(householdId, {
        _id: plan._id,
        days: { $not: { $elemMatch: { date, mealType } } },
        removedSlots: { $not: { $elemMatch: { date, mealType } } }
      }), { $push: { days: { $each: [day], $sort: { date: 1, mealType: -1 } } } });
      changed = true;
    }
  }
  if (changed) {
    return KitchenWeekPlan.findOne(buildScopedFilter(householdId, { _id: plan._id }));
  }
  return plan;
}

export async function createOrGetWeekPlan(weekStartDate, effectiveHouseholdId, guests = 0) {
  const filter = buildScopedFilter(effectiveHouseholdId, { weekStart: weekStartDate });
  const existingPlan = await KitchenWeekPlan.findOne(filter);
  if (existingPlan) {
    return { plan: existingPlan, created: false };
  }

  try {
    const members = await KitchenUser.find(buildScopedFilter(effectiveHouseholdId, {}))
      .select("_id active dinnerActive")
      .lean();
    const lunchAttendeeIds = buildDefaultAttendeeIds(members);
    const dinnerAttendeeIds = members
      .filter((member) => isActiveMember(member) && getMemberDinnerActive(member))
      .map((member) => String(member._id))
      .filter(Boolean);
    const household = await Household.findById(effectiveHouseholdId)
      .select("dinnersEnabled dinnersIncludeInShopping weeklySchedule weekendsEnabledByDefault")
      .lean();
    const dinnersEnabled = Boolean(household?.dinnersEnabled);
    const dinnerIncludeInShopping = Boolean(household?.dinnersIncludeInShopping);
    const weeklySchedule = household?.weeklySchedule;
    const days = [
      ...buildDefaultDays(weekStartDate, lunchAttendeeIds, "lunch", weeklySchedule?.lunchDays),
      ...(dinnersEnabled ? buildDefaultDays(weekStartDate, dinnerAttendeeIds, "dinner", weeklySchedule?.dinnerDays).map((day) => ({
        ...day,
        cookTiming: "same_day",
        includeMainIngredients: dinnerIncludeInShopping,
        includeSideIngredients: dinnerIncludeInShopping
      })) : [])
    ];
    if (household?.weekendsEnabledByDefault) {
      for (const mealType of dinnersEnabled ? ["lunch", "dinner"] : ["lunch"]) {
        const attendeeIds = mealType === "dinner" ? dinnerAttendeeIds : lunchAttendeeIds;
        for (const slot of buildDefaultDays(weekStartDate, attendeeIds, mealType, ["sat", "sun"])) {
          if (days.some(day => day.mealType === mealType && +day.date === +slot.date)) continue;
          slot.defaultWeekend = true;
          if (mealType === "dinner") {
            slot.cookTiming = "same_day";
            slot.includeMainIngredients = slot.includeSideIngredients = dinnerIncludeInShopping;
          }
          days.push(slot);
        }
      }
      days.sort((a, b) => a.date - b.date || b.mealType.localeCompare(a.mealType));
    }
    if (guests) for (const day of days) {
      if (day.mealType === "lunch") {
        day.extraGuests = guests;
        day.servings = day.attendeeCount = day.attendeeIds.length + guests;
      }
    }
    const createdPlan = await KitchenWeekPlan.create({
      weekStart: weekStartDate,
      householdId: effectiveHouseholdId,
      days
    });

    return { plan: createdPlan, created: true };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const concurrentPlan = await KitchenWeekPlan.findOne(filter);
      if (concurrentPlan) {
        return { plan: concurrentPlan, created: false };
      }

      const conflictError = new Error(
        "No se pudo crear el plan semanal por un conflicto de índices en la base de datos."
      );
      conflictError.code = "WEEK_PLAN_INDEX_CONFLICT";
      throw conflictError;
    }

    throw error;
  }
}

export async function ensureWeekPlan(weekStartDate, effectiveHouseholdId, guests = 0) {
  const { plan } = await createOrGetWeekPlan(weekStartDate, effectiveHouseholdId, guests);
  return plan;
}

export async function findWeekPlan(weekStartDate, effectiveHouseholdId) {
  const filter = buildScopedFilter(effectiveHouseholdId, { weekStart: weekStartDate });
  const plan = await KitchenWeekPlan.findOne(filter);
  const household = await Household.findById(effectiveHouseholdId)
    .select("weekendsEnabledByDefault dinnersEnabled dinnersIncludeInShopping").lean();
  if (!plan) {
    if (!household?.weekendsEnabledByDefault) return null;
    return ensureWeekPlan(weekStartDate, effectiveHouseholdId);
  }
  return reconcileDefaultWeekends(plan, effectiveHouseholdId, household);
}

export async function addPendingDinnerSlotsToUpcomingPlans(
  effectiveHouseholdId,
  { explicitlyActivated = false, fromDate = new Date() } = {}
) {
  if (!explicitlyActivated) return { updatedPlans: 0, createdSlots: 0 };
  const fromWeekStart = getWeekStart(fromDate);
  const household = await Household.findById(effectiveHouseholdId)
    .select("dinnersEnabled dinnersIncludeInShopping weeklySchedule")
    .lean();
  if (!household?.dinnersEnabled) return { updatedPlans: 0, createdSlots: 0 };

  const members = await KitchenUser.find(buildScopedFilter(effectiveHouseholdId, {}))
    .select("_id active dinnerActive")
    .lean();
  const dinnerAttendeeIds = members
    .filter((member) => isActiveMember(member) && getMemberDinnerActive(member))
    .map((member) => String(member._id))
    .filter(Boolean);
  const plans = await KitchenWeekPlan.find(buildScopedFilter(effectiveHouseholdId, {
    weekStart: { $gte: fromWeekStart }
  }))
    .sort({ weekStart: 1 })
    .select("_id weekStart days removedSlots")
    .lean();

  let updatedPlans = 0;
  let createdSlots = 0;
  for (const plan of plans) {
    let planChanged = false;
    const dinnerDates = getScheduledWeekDates(plan.weekStart, household.weeklySchedule?.dinnerDays);
    for (const date of dinnerDates) {
      const dateKey = formatDateISO(date);
      const alreadyExists = (plan.days || []).some((day) =>
        day?.mealType === "dinner" && day?.date && formatDateISO(new Date(day.date)) === dateKey
      );
      if (alreadyExists || isRemovedPlanSlot(plan, date, "dinner")) continue;

      const slot = {
        date,
        mealType: "dinner",
        attendeeIds: [...dinnerAttendeeIds],
        extraGuests: 0,
        attendeeCount: dinnerAttendeeIds.length,
        cookTiming: "same_day",
        servings: dinnerAttendeeIds.length,
        includeMainIngredients: Boolean(household.dinnersIncludeInShopping),
        includeSideIngredients: Boolean(household.dinnersIncludeInShopping),
        ingredientOverrides: []
      };
      const result = await KitchenWeekPlan.updateOne(
        buildScopedFilter(effectiveHouseholdId, {
          _id: plan._id,
          days: { $not: { $elemMatch: { date, mealType: "dinner" } } },
          removedSlots: { $not: { $elemMatch: { date, mealType: "dinner" } } }
        }),
        { $push: { days: slot } }
      );
      if (!result.modifiedCount) continue;
      createdSlots += 1;
      planChanged = true;
    }
    if (planChanged) updatedPlans += 1;
  }

  return { updatedPlans, createdSlots };
}

// Old Clerk signups could create the whole week before the owner belonged to the household.
// Explicit absences, guests and previous selections always take precedence.
export async function restoreMissingDiners(plan, householdId) {
  const missing = (plan.days || []).filter(d => !d.attendanceEdited && !d.attendeeIds?.length &&
    !d.extraGuests && !d.attendeeCount && !d.servings);
  if (!missing.length || !plan.householdId) return;
  const members = await KitchenUser.find(buildScopedFilter(householdId, {})).select("_id active dinnerActive").lean();
  for (const day of missing) {
    const ids = buildDefaultAttendeeIds(members.filter(m => day.mealType !== "dinner" || getMemberDinnerActive(m)));
    day.attendeeIds = ids;
    day.servings = day.attendeeCount = ids.length;
  }
}
