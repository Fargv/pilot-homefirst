const dayKey = value => new Date(value).toISOString().slice(0, 10);
const mealKey = (date, type, dish) => [dayKey(date), type || "lunch", String(dish)].join("/");

// Reuse the main dish only. A side or an extra belongs to the original meal.
export function leftoverServings(days) {
  const sources = new Map(days.filter(d => d.mainDishId && !d.isLeftovers)
    .map(d => [mealKey(d.date, d.mealType, d.mainDishId), d]));
  const extras = new Map();
  for (const day of days) {
    if (!day.isLeftovers || !day.leftoversSourceDate || !day.leftoversSourceDishId) continue;
    const source = sources.get(mealKey(day.leftoversSourceDate, day.leftoversSourceMealType, day.leftoversSourceDishId));
    if (!source || dayKey(day.date) < dayKey(source.date) ||
      (dayKey(day.date) === dayKey(source.date) && source.mealType === "dinner")) continue;
    extras.set(source, (extras.get(source) || 0) + Math.max(0, day.servings || day.attendeeCount || 0));
  }
  return extras;
}
