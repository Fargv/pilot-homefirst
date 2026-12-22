/**
 * recipeScaling.js — Ingredient quantity scaling utilities for recipes.
 *
 * Quantity object shape (stored in KitchenDish.recipe.ingredients[].quantity):
 *   {
 *     amount:       Number | null   — numeric value, null for "al gusto"
 *     unit:         String          — one of RECIPE_UNITS[].value
 *     scalable:     Boolean         — false → keep amount unchanged
 *     note:         String?         — e.g. "de vino" for "1 vaso de vino"
 *     originalText: String?         — preserved legacy text
 *   }
 *
 * Backward compat: if quantity is a plain string, display it as-is and
 * attempt conservative parsing only when targetServings is set.
 */

export const RECIPE_UNITS = [
  { value: "g",           label: "g",           scalable: true  },
  { value: "kg",          label: "kg",          scalable: true  },
  { value: "ml",          label: "ml",          scalable: true  },
  { value: "l",           label: "l",           scalable: true  },
  { value: "unidad",      label: "unidad",      scalable: true  },
  { value: "unidades",    label: "unidades",    scalable: true  },
  { value: "cucharadita", label: "cucharadita", scalable: true  },
  { value: "cucharada",   label: "cucharada",   scalable: true  },
  { value: "cucharadas",  label: "cucharadas",  scalable: true  },
  { value: "taza",        label: "taza",        scalable: true  },
  { value: "tazas",       label: "tazas",       scalable: true  },
  { value: "vaso",        label: "vaso",        scalable: true  },
  { value: "vasos",       label: "vasos",       scalable: true  },
  { value: "pizca",       label: "pizca",       scalable: false },
  { value: "al gusto",    label: "al gusto",    scalable: false },
  { value: "oz",          label: "oz",          scalable: true  },
  { value: "lb",          label: "lb",          scalable: true  },
];

const NON_SCALABLE_UNITS = new Set(["al gusto", "pizca"]);

function asPositiveNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function isUnitScalable(unit) {
  return !NON_SCALABLE_UNITS.has(unit);
}

export function getRecipeBaseServings(recipeOrDish) {
  const recipe = recipeOrDish?.recipe || recipeOrDish || {};
  return (
    asPositiveNumber(recipe.baseServings) ??
    asPositiveNumber(recipe.servings) ??
    asPositiveNumber(recipeOrDish?.baseServings) ??
    4
  );
}

export function getInitialServings({ recipe, dish, plannedMeal, context } = {}) {
  const baseServings = getRecipeBaseServings(recipe ? { ...dish, recipe } : dish);
  if (context === "planning" || context === "week") {
    return (
      asPositiveNumber(plannedMeal?.servings) ??
      asPositiveNumber(plannedMeal?.attendeeCount) ??
      asPositiveNumber(dish?.servings) ??
      baseServings
    );
  }
  if (context === "guided") {
    return asPositiveNumber(plannedMeal?.servings) ?? asPositiveNumber(dish?.servings) ?? baseServings;
  }
  return baseServings;
}

const spoon = /^(cdtas?|cdas?|cucharad(?:ita)?s?|pizcas?)$/i;
const fractions = [[0,""],[.25,"1/4"],[1/3,"1/3"],[.5,"1/2"],[2/3,"2/3"],[.75,"3/4"],[1,""]];
export function formatScaledQuantityAmount(amount, unit) {
  if (amount == null || !Number.isFinite(Number(amount))) return null;
  amount=Number(amount);
  if (unit==="g" || unit==="ml") return String(amount>0?Math.max(1,Math.round(amount)):0);
  if (/^(kg|l|oz|lb)$/.test(unit)) return Number(amount.toFixed(2)).toLocaleString("es-ES");
  if (spoon.test(unit) && amount>0 && amount<.1875) return "una pizca";
  const whole=Math.floor(amount), fraction=amount-whole;
  const [value,label]=fractions.reduce((best,next)=>Math.abs(next[0]-fraction)<Math.abs(best[0]-fraction)?next:best);
  if (value===1) return String(whole+1);
  if (!whole && !value && amount>0) return "1/4";
  return [whole||(!label?"0":""),label].filter(v=>v!=="").join(" ");
}
export const formatScaledAmount = formatScaledQuantityAmount;
function formatDisplayUnit(unit, amount) {
  const plurals={unidad:"unidades",cucharada:"cucharadas",cucharadita:"cucharaditas",taza:"tazas",vaso:"vasos",pechuga:"pechugas",huevo:"huevos",rama:"ramas",diente:"dientes",pizca:"pizcas"};
  const singular=Object.keys(plurals).find(key=>key===unit || plurals[key]===unit);
  return singular ? Number(amount)>1?plurals[singular]:singular : unit;
}
export function formatCulinaryQuantity(amount,unit,note) {
  if(amount==null) return [unit==="pizca"?"una pizca":unit,note].filter(Boolean).join(" ");
  const formatted=formatScaledQuantityAmount(amount,unit);
  if (formatted==="una pizca") return [formatted,note].filter(Boolean).join(" ");
  return [formatted,formatDisplayUnit(unit,amount),note].filter(Boolean).join(" ");
}

/**
 * Scale a structured quantity object.
 * Leaves the object unchanged when scalable === false or when
 * baseServings / targetServings are missing / equal.
 */
export function scaleIngredientQuantity(qty, baseServings, targetServings, name) {
  if (!qty || typeof qty !== "object") return qty;

  if (typeof qty.amount !== "number" || qty.amount === null) return qty;
  if (!baseServings || !targetServings || baseServings <= 0) return qty;
  if (baseServings === targetServings) return qty;
  return { ...qty, amount: scaledMeasure(qty, name, qty.amount, qty.amount * (targetServings / baseServings)) };
}

export function scaleRecipeIngredients({ ingredients = [], baseServings, targetServings } = {}) {
  const safeBase = asPositiveNumber(baseServings) ?? 4;
  const safeTarget = asPositiveNumber(targetServings) ?? safeBase;
  return (Array.isArray(ingredients) ? ingredients : []).map((item) => ({
    ...item,
    displayQuantity: displayIngredientQuantity(item, safeBase, safeTarget),
  }));
}

/**
 * Returns the display string for an ingredient, scaling if possible.
 * Works with both legacy string quantities and structured objects.
 */
export function displayIngredientQuantity(item, baseServings, targetServings) {
  const qty = item?.quantity;

  if (qty == null || qty === "") return "";

  const parsed = typeof qty === "string" ? parseQuantityText(qty) : qty;
  if (!parsed || typeof parsed !== "object") return String(qty);
  const scaled = scaleIngredientQuantity(parsed,baseServings,targetServings,item.name);
  return formatCulinaryQuantity(scaled.amount,scaled.unit,scaled.note) || scaled.originalText || "";

}

/**
 * Convert an ingredient's quantity (string or object) to a structured
 * editor representation. Called in edit mode to pre-populate fields.
 */
export function getStructuredQty(quantity) {
  if (!quantity) return { amount: null, unit: "", scalable: true };
  if (typeof quantity === "object") return quantity;
  const parsed = parseQuantityText(String(quantity));
  if (parsed) return parsed;
  return { amount: null, unit: "", scalable: true, originalText: String(quantity) };
}

// ─── Conservative text parser ──────────────────────────────────────────────────

const WORD_NUMBERS = {
  un: 1, una: 1, uno: 1,
  dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};

const UNIT_ALIASES = {
  g: "g", gr: "g", gramo: "g", gramos: "g",
  kg: "kg", kilo: "kg", kilos: "kg", kilogramo: "kg", kilogramos: "kg",
  ml: "ml", mililitro: "ml", mililitros: "ml",
  l: "l", litro: "l", litros: "l",
  cucharada: "cucharada", cucharadas: "cucharadas", cda: "cucharada", cdas: "cucharadas",
  cucharadita: "cucharadita", cucharaditas: "cucharadita", cdta: "cucharadita", cdtas: "cucharadita",
  taza: "taza", tazas: "tazas",
  vaso: "vaso", vasos: "vasos",
  pechuga:"pechuga", pechugas:"pechuga", huevo:"huevo", huevos:"huevo",
  unidad: "unidad", unidades: "unidades", ud: "unidad", uds: "unidades",
  pizca: "pizca", pizcas: "pizca",
  oz: "oz", onza: "oz", onzas: "oz",
  lb: "lb", libra: "lb", libras: "lb",
};

/**
 * Conservatively parses a quantity string into a structured object.
 * Returns null when the string cannot be parsed with confidence.
 *
 * Examples:
 *   "100 g"           → { amount: 100, unit: "g", scalable: true }
 *   "1 taza"          → { amount: 1,   unit: "taza", scalable: true }
 *   "una cucharada"   → { amount: 1,   unit: "cucharada", scalable: true }
 *   "un vaso de vino" → { amount: 1,   unit: "vaso", note: "vino", scalable: true }
 *   "al gusto"        → { amount: null, unit: "al gusto", scalable: false }
 *   "pizca de sal"    → { amount: null, unit: "pizca", note: "sal", scalable: false }
 */
export function parseQuantityText(text) {
  if (!text) return null;
  const t = text.trim().toLowerCase();

  // "al gusto" — non-scalable
  if (t === "al gusto" || t.startsWith("al gusto")) {
    return { amount: null, unit: "al gusto", scalable: false, originalText: text };
  }

  // "pizca [de X]" — non-scalable
  if (t === "pizca" || t.startsWith("pizca ") || t === "una pizca" || t.startsWith("una pizca ")) {
    const raw = t.replace(/^(una\s+)?pizca(\s+de)?/, "").trim();
    return { amount: null, unit: "pizca", scalable: false, ...(raw ? { note: raw } : {}), originalText: text };
  }

  // Normalize unicode fractions and written fractions
  let s = t
    .replace(/¼/g, "0.25").replace(/½/g, "0.5").replace(/¾/g, "0.75")
    .replace(/(\d+)\s+(\d+)\/(\d+)/g, (_, w,n,d)=>String(Number(w)+Number(n)/Number(d)))
    .replace(/(\d+)\/(\d+)/g, (_, n, d) => String(Number(n) / Number(d)));

  // Extract leading amount: word number or numeric
  let amount = null;
  for (const [word, val] of Object.entries(WORD_NUMBERS)) {
    if (s === word || s.startsWith(`${word} `)) {
      amount = val;
      s = s.slice(word.length).trim();
      break;
    }
  }
  if (amount === null) {
    const m = s.match(/^(\d+(?:[.,]\d+)?)\s*/);
    if (m) {
      amount = parseFloat(m[1].replace(",", "."));
      s = s.slice(m[0].length);
    }
  }

  if (amount === null) return null;

  // Identify unit from alias table
  for (const [alias, canonical] of Object.entries(UNIT_ALIASES)) {
    if (s === alias || s.startsWith(`${alias} `) || s.startsWith(`${alias}s `)) {
      const unit = canonical;
      let note = s.slice(alias.length).trim();
      if (note.startsWith("de ")) note = note.slice(3);
      return {
        amount,
        unit,
        scalable: isUnitScalable(unit),
        ...(note ? { note } : {}),
        originalText: text
      };
    }
  }

  return null; // Unrecognized unit — don't guess
}

// Measured seasonings in old packs were flagged fixed. Round spoonfuls to eighths
// (minimum 1/8), lemons to quarters. Unmeasured "al gusto" remains text.
function scaledMeasure(qty, name, original, scaled) {
  if (!original || original === scaled) return original;
  if (/^(aceite|sal|pimienta|lim[oó]n)\b/i.test(name || "")) {
    const denominator = /^(cdas?|cdtas?|cucharad(?:ita)?s?|pizcas?)$/i.test(qty.unit) ? 8 :
      /^lim[oó]n/i.test(name) && /^(ud|unidad(?:es)?)$/i.test(qty.unit) ? 4 : 0;
    return denominator ? Math.max(1, Math.round(scaled * denominator)) / denominator : scaled;
  }
  return qty.scalable === false ? original : scaled;
}

// Replace only measured ingredients, never cooking times or temperatures.
export function stepText(step, ingredients, base, people) {
  const refs = step.ingredientRefs || step.stepIngredients || [];
  return String(step.text || "").replace(/\b\d+(?:[.,/]\d+)?\s*(?:cdas?|cdtas?|cucharad(?:ita)?s?|gramos?|g|ml|uds?|unidades?)\b(?: de)?\s+([a-záéíóúñ]+)/gi,
    (match, word) => {
      const starts = i => i.name?.toLowerCase().split(" ")[0] === word.toLowerCase();
      const item = ingredients.find(starts);
      if (!item || (refs.length && !refs.some(starts)) || !item.quantity?.amount) return match;
      return displayIngredientQuantity(item,base,people) + " de " + word;
    });
}
