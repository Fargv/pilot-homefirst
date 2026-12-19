import { apiRequest } from "./api.js";

const path = "/compra-local.js";
export const deviceList = () => import(/* @vite-ignore */ path);
export function clearForeignShopping(user) {
  try {
    const stored = localStorage.getItem("lf-shopping-v1");
    if (!stored || stored === [user?.id, user?.activeHouseholdId || user?.householdId].join("/")) return;
    localStorage.removeItem("lf-shopping-v1");
    void deviceList().then(db => !db.currentScope() && db.forgetShopping()).catch(() => console.warn("Copia local inaccesible."));
  } catch { console.warn("Almacenamiento del dispositivo bloqueado."); }
}

const active = new Map();
export async function syncDeviceList(user) {
  try { if (!localStorage.getItem("lf-shopping-v1")) return; }
  catch { return "No se puede acceder a la copia local en este dispositivo."; }
  const db = await deviceList();
  const scope = db.scopeOf(user);
  if (!scope || db.currentScope() !== scope) return;
  if (active.has(scope)) return active.get(scope);
  const job = run(db, scope).finally(() => active.delete(scope));
  active.set(scope, job);
  return job;
}

async function run(db, scope) {
  const weeks = (await db.readWeeks(scope)).filter(w => w.changes.length);
  if (!weeks.length) return;
  const me = await apiRequest("/api/kitchen/auth/me");
  if (db.scopeOf(me.user) !== scope) throw new Error("Revisa el hogar activo para sincronizar.");
  let conflict = false;
  for (const week of weeks) {
    for (const change of week.changes) {
      if (scope !== db.currentScope()) return;
      if (Date.now() >= week.time + 86400000) { conflict = true; break; }
      let accepted = true;
      const item = week.items.find(i => i.id === change.id);
      try {
        await apiRequest(`/api/kitchen/shopping/${week.week}/item`, {
          method: "PUT", body: JSON.stringify({ itemId: item.id, canonicalName: item.canonicalName,
            status: change.status, offlineScope: scope, expectedStatus: item.status })
        });
      } catch (error) {
        if (![404,409].includes(error.status)) throw error;
        accepted = false;
        conflict = true;
      }
      await db.acknowledge(scope, week.week, change, accepted);
    }
  }
  return conflict ? "Algunos productos cambiaron en casa. Se conserva el estado del servidor. Revisa la lista." : "Lista sincronizada.";
}
