import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { catalogRecipeContentHash } from "../src/kitchen/catalogMetadata.js";
import { validatePersonalization } from "../src/kitchen/personalizationContract.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../catalog-packs");
const files = (await fs.readdir(root)).filter((name) => name.endsWith(".json")).sort();
const report = { directory: "backend/catalog-packs", files: files.length, dishes: 0, withPersonalization: 0, validPersonalization: 0, invalidPersonalization: 0, missingPersonalization: 0, invalid: [] };
// Produce review candidates only. Never write into packs or certify dietary suitability.
const review = process.argv.includes("--review");
const candidates = [];
report.coverage = { referenceYield:0, estimatedTime:0, measuredIngredients:0, ingredients:0, equipment:0, storage:0, reheating:0 };
for (const file of files) {
  const pack = JSON.parse(await fs.readFile(path.join(root, file), "utf8"));
  for (const [index, dish] of (Array.isArray(pack.dishes) ? pack.dishes : []).entries()) {
    report.dishes += 1;
    const recipe = dish.recipe || {};
    const amount = recipe.baseServings ?? recipe.servings;
    const baseServings = Number.isFinite(amount) && amount > 0 ? amount : null;
    const minutes = Number(/^(\d+)(?: min)?$/.exec(String(dish.estimatedPrepTime))?.[1]);
    if (baseServings) report.coverage.referenceYield++;
    if (minutes > 0) report.coverage.estimatedTime++;
    if (dish.personalization?.requiredEquipment?.length) report.coverage.equipment++;
    if (recipe.storage) report.coverage.storage++;
    if (recipe.reheating) report.coverage.reheating++;
    for (const ing of recipe.ingredients || []) {
      report.coverage.ingredients++;
      if (Number.isFinite(ing.quantity?.amount) && ing.quantity?.unit) report.coverage.measuredIngredients++;
    }
    if (review && !dish.personalization && typeof dish.isDinner === "boolean") {
      const proposed = {
        schemaVersion:1, mealSlots:[dish.isDinner ? "dinner" : "lunch"], ingredientsComplete:"unknown",
        baseServings, provenance:{source:file, sourceVersion:String(pack.version || "snapshot-1"),
          contentHash:catalogRecipeContentHash(dish)}
      };
      if (!validatePersonalization(proposed).valid) throw new Error("Ficha no válida en " + file);
      candidates.push({file,index,name:dish.name,estimatedMinutes:minutes || null,proposed});
    }
    if (dish.personalization === undefined) {
      report.missingPersonalization += 1;
      continue;
    }
    report.withPersonalization += 1;
    const result = validatePersonalization(dish.personalization);
    if (result.valid) report.validPersonalization += 1;
    else {
      report.invalidPersonalization += 1;
      report.invalid.push({ file, dishIndex: index, errors: result.errors });
    }
  }
}
if (review) report.candidates = candidates;
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
