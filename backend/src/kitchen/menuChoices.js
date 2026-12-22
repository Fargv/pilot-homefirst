import { createHash } from "node:crypto";
import { isEligibleForHardRestrictions } from "./personalizationContract.js";

const normalize = text => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export function parseChoices(value = {}) {
  const limits = [0, 15, 30, 45, 60, 90];
  const minutes = Number(value.minutes ?? 0);
  if (!limits.includes(minutes)) throw new Error("Tiempo no válido.");
  const list = key => {
    const words = value[key] ?? [];
    if (!Array.isArray(words) || words.length > 20 || words.some(w => typeof w !== "string" || w.length > 60))
      throw new Error("Usa como máximo 20 palabras o nombres de hasta 60 caracteres.");
    return [...new Set(words.map(normalize).filter(Boolean))];
  };
  return { minutes, equipmentToAvoid:list("equipmentToAvoid"), likes: list("likes"), avoid: list("avoid"), allergens: list("allergens"), diets: list("diets") };
}

export function rankDishes(dishes, preferences, body = {}, seed = "") {
  const favorites = new Set(Array.isArray(body.favorites) ? body.favorites.slice(0, 500) : []);
  const profiles = preferences.filter(Boolean);
  return dishes.flatMap(dish => {
    if (body.myDishesOnly && dish.scope !== "household") return [];
    if (body.packId && String(dish.sourcePackId || "") !== String(body.packId)) return [];
    const ingredients = [...(dish.ingredients || []), ...(dish.recipe?.ingredients || [])];
    const text = normalize([dish.name, ...ingredients.flatMap(i => [i.displayName, i.name, i.canonicalName])].join(" "));
    const method = normalize([dish.name, JSON.stringify(dish.recipe?.steps || "")].join(" "));
    const minutes = Number(dish.recipe?.prepMinutes || 0) + Number(dish.recipe?.cookMinutes || 0);
    const reasons = [];
    let score = 0;
    for (const profile of profiles) {
      // No evidence verifier is configured yet. A hard restriction must never fall back to a keyword guess.
      if (!isEligibleForHardRestrictions(dish.personalization, profile).eligible) return [];
      if (profile.equipmentToAvoid?.some(term => method.includes(term))) return [];
      if (profile.avoid?.some(term => text.includes(term))) return [];
      if (profile.likes?.some(term => text.includes(term))) {
        score += 4;
        reasons.push("encaja con los gustos de la mesa");
      }
      if (profile.minutes && minutes > 0 && minutes <= profile.minutes) {
        score += 3;
        reasons.push(`${minutes} min`);
      }
    }
    const id = String(dish.masterId || dish._id);
    if (favorites.has(id)) { score += 2; reasons.push("favorito"); }
    const tie = createHash("sha256").update(seed + ":" + id).digest("hex");
    return [{ dish, score, tie, reasons: [...new Set(reasons)] }];
  }).sort((a,b) => b.score - a.score || a.tie.localeCompare(b.tie));
}
