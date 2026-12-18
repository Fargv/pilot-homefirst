export function madridDay(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(now);
}

export function canSuggest(day, today, overwrite) {
  return day.date.toISOString().slice(0, 10) >= today &&
    (overwrite || (!day.mainDishId && !day.isLeftovers));
}

export function dinersForAssignment(day, ids, defaults) {
  if (ids.length || day.extraGuests > 0 || day.attendanceEdited) return ids;
  return defaults;
}
