export function recipeTime(dish) {
  const { prepMinutes, cookMinutes } = dish.recipe || {};
  if (prepMinutes == null || cookMinutes == null) {
    const steps = dish.recipe?.steps;
    return Array.isArray(steps) ? Math.round(steps.reduce((n, step) => n + (Number(step?.durationSeconds) || 0), 0) / 60) || null : null;
  }
  const total = Number(prepMinutes) + Number(cookMinutes);
  return Number.isFinite(total) && total > 0 ? total : null;
}

function clean(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

function filtered(ids, dishes, mode, query) {
  const choices = ids.map(id => dishes.get(id)).filter(Boolean);
  if (mode === "time") {
    return choices.filter(recipeTime).sort((a, b) => recipeTime(a) - recipeTime(b));
  }
  if (mode !== "ingredient" || !clean(query)) return choices;
  return choices.filter(dish => {
    const ingredients = [...(dish.ingredients || []), ...(dish.recipe?.ingredients || [])];
    return ingredients.length && ![dish, ...ingredients].some(entry =>
      clean([entry.name, entry.displayName, entry.canonicalName].join(" ")).includes(clean(query)));
  });
}

export function alternatives(ids, dishes, mode, query) {
  const seen = new Set();
  return filtered(ids,dishes,mode,query).filter(dish=>{
    const key = clean(dish.name).replace(/\b(spaghetti|espaguetis?|macarrones)\b/g,"pasta")
      .replace(/\b(bolognese|bolonesa)\b/g,"bolonesa").replace(/\ba la\b/g,"").replace(/\s+/g," ").trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function alternativePools(dishes, currentId, mealType, search = "") {
  const distinct = new Map([...dishes.values()].filter(dish => dish?._id).map(dish => [String(dish._id), dish]));
  const eligible = [...distinct.values()].filter(dish => String(dish._id) !== String(currentId) && dish.active !== false && !dish.sidedish && !dish.isArchived && !dish.deletedAt && Boolean(dish.isDinner) === (mealType === "dinner"));
  return {
    own: eligible.filter(dish => clean(dish.name).includes(clean(search))),
    random: eligible.filter(dish => dish.allowRandom !== false && !dish.special),
  };
}
