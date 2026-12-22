export function isOldEnough(year, date, now = new Date()) {
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid"}).format(now);
  const limit = Number(today.slice(0,4))-16;
  if (!Number.isInteger(year) || year < 1900 || year > limit) return false;
  if (year < limit) return true;
  if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) || !date.startsWith(year+"-")) return false;
  const birth = new Date(date);
  return Number.isFinite(+birth) && birth.toISOString().startsWith(date) && date.slice(5) <= today.slice(5);
}
