import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const [baseUrl, outputDir] = process.argv.slice(2);
if (!baseUrl || !outputDir) throw new Error("Uso: node scripts/visual-qa.mjs <url> <carpeta>");

const householdId = "65aa00000000000000000001";
const userId = "65aa00000000000000000002";
const categories = [
  { _id: "c1", name: "Verdura", slug: "verdura", colorBg: "#F4F5F7", colorText: "#4E535B", order: 1 },
  { _id: "c2", name: "Despensa", slug: "despensa", colorBg: "#F4F5F7", colorText: "#4E535B", order: 2 }
];
const dishes = [
  { _id: "d1", name: "Pollo al horno con patatas", allowRandom: true, dishCategoryId: { _id: "dc1", name: "Platos principales" }, ingredients: [{ displayName: "Pollo" }, { displayName: "Patatas" }, { displayName: "Romero" }], recipe: { ingredients: [{ name: "Pollo" }], steps: "Precalienta el horno. Asa el pollo con las patatas y el romero durante 50 minutos." } },
  { _id: "d2", name: "Crema de calabacín", allowRandom: true, dishCategoryId: { _id: "dc2", name: "Cremas" }, ingredients: [{ displayName: "Calabacín" }, { displayName: "Puerro" }], recipe: { ingredients: [{ name: "Calabacín" }], steps: "Cuece la verdura y tritura hasta obtener una crema fina." } },
  { _id: "d3", name: "Lentejas con verduras", allowRandom: true, dishCategoryId: { _id: "dc1", name: "Platos principales" }, ingredients: [{ displayName: "Lentejas" }, { displayName: "Zanahoria" }], recipe: { ingredients: [{ name: "Lentejas" }], steps: "Sofríe la verdura, añade las lentejas y cuece a fuego suave." } }
];
const shoppingItems = ["Leche", "Pan integral", "Tomates", "Plátanos", "Arroz", "Huevos", "Yogures", "Calabacín", "Pollo", "Patatas", "Café", "Aceite de oliva", "Puerro", "Lentejas", "Zanahorias"];

function response(url) {
  const pathname = new URL(url).pathname;
  const user = { _id: userId, id: userId, displayName: "Ana", initials: "AN", email: "ana@example.test", role: "owner", householdId, activeHouseholdId: householdId, subscriptionPlan: "pro", subscriptionStatus: "active", consentAcceptedAt: new Date().toISOString() };
  if (pathname.endsWith("/auth/me")) return { ok: true, user };
  if (pathname.includes("monetization") || pathname.includes("public-config")) return { enabled: true, subscriptionsEnabled: true };
  if (pathname.endsWith("/users/members")) return { users: [user, { _id: "u2", displayName: "Carlos", initials: "CA", role: "member", active: true, canCook: true }] };
  if (pathname.endsWith("/household/summary")) return { household: { _id: householdId, name: "Casa García", dinnersEnabled: true, dinnersIncludeInShopping: true, avoidRepeatsEnabled: true, avoidRepeatsWeeks: 2, monthlyBudget: 450, cycleStartDay: 1, subscriptionPlan: "pro", subscriptionStatus: "active" } };
  if (pathname.includes("/weeks/")) return { plan: { weekStart: "2026-12-14", householdId, days: [
    { date: "2026-12-14", mainDishId: "d1", mainDishName: dishes[0].name, cookUserId: userId, diners: 4 },
    { date: "2026-12-15", mainDishId: "d2", mainDishName: dishes[1].name, cookUserId: "u2", diners: 3 },
    { date: "2026-12-16", mainDishId: "d3", mainDishName: dishes[2].name, cookUserId: userId, diners: 4 }
  ] } };
  if (pathname.endsWith("/dishes")) return { dishes };
  if (pathname.includes("/shopping/")) {
    const items = shoppingItems.map((name, index) => ({ itemId: `i${index}`, displayName: name, canonicalName: name.toLowerCase(), occurrences: 1, status: "pending", source: index < 3 ? "manual" : "plan", categoryId: index % 2 ? "c2" : "c1" }));
    return { list: { householdId, items }, stores: [], budget: { spent: 126.42, weeklyBudget: 111.77 }, featureAvailability: { budget: true }, pendingByCategory: categories.map(category => ({ categoryId: category._id, categoryInfo: category, items: items.filter(item => item.categoryId === category._id) })), purchasedByStoreDay: [], pendingPurchaseSessions: [], currentPurchaseSession: null };
  }
  if (pathname.endsWith("/catalog/packs")) return { wallet: { totalBites: 165 }, packs: [
    { id: "p1", title: "Cenas de diario", subtitle: "20 recetas sencillas", description: "Ideas rápidas para organizar las cenas de la semana.", dishPreview: [], priceCents: 399, priceBites: 200, entitlement: {} },
    { id: "p2", title: "Cocina mediterránea", subtitle: "24 recetas familiares", description: "Platos reconocibles con ingredientes cotidianos.", dishPreview: [], priceCents: 499, priceBites: 250, entitlement: {} },
    { id: "p3", title: "Robot de cocina", subtitle: "20 recetas adaptadas", description: "Recetas guiadas para los robots más habituales.", dishPreview: [], priceCents: 299, priceBites: 150, entitlement: {} }
  ] };
  if (pathname.startsWith("/api/categories")) return { categories };
  if (pathname.includes("dish-categories")) return { categories: [{ _id: "dc1", name: "Platos principales" }, { _id: "dc2", name: "Cremas" }] };
  if (pathname.includes("invitations")) return { invitations: [] };
  if (pathname.includes("invite-code")) return { inviteCode: "CASA-2026" };
  if (pathname.includes("favorites")) return { favoriteDishIds: [] };
  if (pathname.includes("onboarding")) return { completed: true, dismissed: true, challenges: [], progress: { completed: 5, total: 5 } };
  if (pathname.includes("weekly")) return { challenges: [], completed: 0, total: 4 };
  return { ok: true, categories: [], users: [], dishes: [], packs: [] };
}

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(), args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" });
await context.addInitScript(() => localStorage.setItem("kitchen_token", "visual-qa"));
const page = await context.newPage();
await page.route("**/api/**", async route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(response(route.request().url())) }));
const screens = [
  ["planificacion", "/kitchen/semana", "Planificación"],
  ["lista", "/kitchen/compra", "Lista de la compra"],
  ["mi-cocina", "/kitchen/platos", "Mi Cocina"],
  ["catalogo", "/kitchen/catalogo", "Catálogo"],
  ["configuracion", "/kitchen/configuracion", "Buscar ajustes"]
];
for (const [name, route, marker] of screens) {
  await page.goto(baseUrl + route, { waitUntil: "networkidle" });
  await page.getByText(marker, { exact: false }).first().waitFor({ timeout: 15000 });
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const headerLines = await page.locator(".page-header").first().evaluate(element => Math.round(element.getBoundingClientRect().height));
  console.log(name, { overflow, headerHeight: headerLines });
}
await browser.close();
