// A leftover is a snapshot, never a recipe reference for shopping or rotation.
export function setLeftovers(day, input) {
  const sources = input.leftoverSources;
  if (!Array.isArray(sources) || sources.length > 15 || typeof input.leftoverText !== "string"
    || (!sources.length && !input.leftoverText) || ![null,"1","2","all"].includes(input.leftoverPortion ?? null)) return false;
  const seen = new Set();
  for (const source of sources) {
    const age = (+day.date - Date.parse(source?.date)) / 86400000;
    const slot = source?.date + "/" + source?.mealType;
    if (!Number.isInteger(age) || age < 0 || age > 7 || (!age && source.mealType === "dinner")
      || !/^\d{4}-\d\d-\d\d$/.test(source.date) || !["lunch","dinner"].includes(source.mealType)
      || !/^[a-f0-9]{24}$/i.test(source.mainDishId) || typeof source.dishName !== "string" || !source.dishName
      || seen.has(slot)) return false;
    seen.add(slot);
  }
  Object.assign(day, {
    isLeftovers:true, leftoverSources:sources, leftoverText:input.leftoverText,
    leftoverPortion:input.leftoverPortion ?? null,
    leftoversSourceDate:null, leftoversSourceMealType:null, leftoversSourceDishId:null, leftoversSourceDishName:null,
    mainDishId:null, sideDishId:null, cookUserId:null,
    includeMainIngredients:false, includeSideIngredients:false, ingredientOverrides:[], baseIngredientExclusions:[]
  });
  return true;
}

export function clearSnapshot(day) {
  day.leftoverSources = [];
  day.leftoverText = "";
  day.leftoverPortion = null;
}
