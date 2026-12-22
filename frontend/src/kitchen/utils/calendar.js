// Device-local "today". Stored YYYY-MM-DD values represent calendar days, not instants.
export function localDay(now = new Date()) {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
}

export function shiftDay(iso, offset) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(iso) {
  const date = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return "";
  return shiftDay(iso, 1 - (date.getUTCDay() || 7));
}
