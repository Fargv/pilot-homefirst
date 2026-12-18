export function recipeTime(dish) {
  const { prepMinutes, cookMinutes } = dish.recipe || {};
  if (prepMinutes == null || cookMinutes == null) return null;
  const total = Number(prepMinutes) + Number(cookMinutes);
  return Number.isFinite(total) && total > 0 ? total : null;
}

function clean(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export function alternatives(ids, dishes, mode, query) {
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
