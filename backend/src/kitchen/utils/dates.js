export function parseISODate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function formatDateISO(date) {
  return date.toISOString().slice(0, 10);
}

export function getWeekStart(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day; // Monday as start
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

export function getWeekDates(weekStart) {
  const dates = [];
  for (let i = 0; i < 5; i += 1) {
    dates.push(getWeekDate(weekStart, i));
  }
  return dates;
}

export function getWeekDate(weekStart, offset = 0) {
  const d = new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
}

export function isSameDay(a, b) {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

// Week keys represent local calendar dates, stored as UTC midnight.
export function currentMadridWeek(now = new Date()) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(now);
  return getWeekStart(new Date(today));
}
