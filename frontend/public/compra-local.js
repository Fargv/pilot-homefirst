// One explicitly enabled device, one household at a time. Never store credentials or API responses.
const scopeKey = "lf-shopping-v1";
export const expiresAt = week => week.time + 86400000;
export function currentScope() {
  try { return localStorage.getItem(scopeKey); }
  catch { return null; }
}
function freshWeeks(store, weeks, scope) {
  const now = Date.now();
  return weeks.filter(w => {
    if (scope === w.scope && now < expiresAt(w)) return true;
    store.delete(w.week);
    return false;
  });
}
export const scopeOf = user => user?.id && (user.activeHouseholdId || user.householdId)
  ? [user.id, user.activeHouseholdId || user.householdId].join("/") : null;

let database;
function transaction(action) {
  database ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(scopeKey, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("weeks");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return database.then(db => new Promise((resolve, reject) => {
    const tx = db.transaction("weeks", "readwrite");
    const store = tx.objectStore("weeks");
    const req = store.getAll();
    let result;
    req.onsuccess = () => { result = action(store, req.result); };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
  }));
}

export async function forgetShopping() {
  localStorage.removeItem(scopeKey);
  await transaction(store => store.clear());
}
export async function enable(scope) {
  if (!scope) throw new Error("Falta el hogar");
  await forgetShopping();
  localStorage.setItem(scopeKey, scope);
}
export function snapshot(scope, week, list) {
  if (!scope || scope !== currentScope() || String(list?.householdId) !== scope.split("/")[1]) return;
  return transaction((store, weeks) => {
    if (scope !== currentScope()) return;
    const previous = freshWeeks(store, weeks, scope).find(w => w.scope === scope && w.week === week);
    const items = list.items.filter(i => i.itemId).map(i => ({
      id: i.itemId, name: i.displayName, canonicalName: i.canonicalName, status: i.status,
      measure: i.quantity != null ? [i.quantity,i.unit].filter(Boolean).join(" ") : "× " + (i.occurrences || 1)
    }));
    if (!previous?.changes.length) store.put({ scope, week, time: Date.now(), items, changes: [] }, week);
  });
}
export function readWeeks(scope) {
  return transaction((store, weeks) => {
    if (!scope || scope !== currentScope()) return [];
    return freshWeeks(store, weeks, scope).reverse();
  });
}
export function toggle(scope, week, id, checked) {
  return transaction((store, weeks) => {
    const w = weeks.find(w => w.week === week && w.scope === scope);
    const item = w?.items.find(i => i.id === id);
    if (!item || scope !== currentScope() || Date.now() >= expiresAt(w)) return false;
    w.changes = w.changes.filter(c => c.id !== id);
    const status = checked ? "purchased" : "pending";
    if (status !== item.status) w.changes.push({ id, status, key: crypto.randomUUID() });
    store.put(w, week);
    return true;
  });
}
export function acknowledge(scope, week, change, accepted) {
  return transaction((store, weeks) => {
    const w = weeks.find(w => w.week === week && w.scope === scope);
    if (scope !== currentScope() || !w?.changes.some(c => c.key === change.key)) return;
    w.changes = w.changes.filter(c => c.key !== change.key);
    if (accepted) w.items.find(i => i.id === change.id).status = change.status;
    else w.items = w.items.filter(i => i.id !== change.id);
    store.put(w, week);
  });
}
