import test from "node:test";
import assert from "node:assert/strict";
import {
  displayIngredientQuantity,
  formatScaledQuantityAmount,
  getInitialServings,
  getRecipeBaseServings,
  scaleRecipeIngredients,
} from "./recipeScaling.js";

const smokeRecipe = {
  baseServings: 4,
  ingredients: [
    { name: "Calabacin", quantity: { amount: 4, unit: "unidades", note: "medianas", scalable: true } },
    { name: "Queso fresco", quantity: { amount: 150, unit: "g", scalable: true } },
    { name: "Caldo", quantity: { amount: 600, unit: "ml", scalable: true } },
    { name: "Aceite", quantity: { amount: 1, unit: "cucharada", scalable: true } },
    { name: "Sal y pimienta", quantity: { amount: null, unit: "al gusto", scalable: false } },
  ],
};

test("scales structured recipe ingredients from base servings to target servings", () => {
  const scaled = scaleRecipeIngredients({
    ingredients: smokeRecipe.ingredients,
    baseServings: smokeRecipe.baseServings,
    targetServings: 5,
  }).map((item) => item.displayQuantity);

  assert.deepEqual(scaled, [
    "5 unidades medianas",
    "188 g",
    "750 ml",
    "1 1/4 cucharadas",
    "al gusto",
  ]);
});

test("formats culinary units as friendly fractions and metric units as numbers", () => {
  assert.equal(formatScaledQuantityAmount(0.25, "taza"), "1/4");
  assert.equal(formatScaledQuantityAmount(0.5, "cucharada"), "1/2");
  assert.equal(formatScaledQuantityAmount(0.75, "taza"), "3/4");
  assert.equal(formatScaledQuantityAmount(1.25, "cucharadas"), "1 1/4");
  assert.equal(formatScaledQuantityAmount(1.5, "vasos"), "1 1/2");
  assert.equal(formatScaledQuantityAmount(125, "g"), "125");
  assert.equal(formatScaledQuantityAmount(750, "ml"), "750");
});

test("keeps non-scalable and unsafe legacy quantities unchanged", () => {
  assert.equal(
    displayIngredientQuantity({ name: "Sal", quantity: "al gusto" }, 4, 5),
    "al gusto"
  );
  assert.equal(
    displayIngredientQuantity({ name: "Hierbas", quantity: "un puñado generoso" }, 4, 5),
    "un puñado generoso"
  );
});

test("displays scaled ingredient quantities with culinary fractions", () => {
  assert.equal(
    displayIngredientQuantity({ name: "Aceite", quantity: { amount: 1, unit: "cucharada", scalable: true } }, 4, 5),
    "1 1/4 cucharadas"
  );
  assert.equal(
    displayIngredientQuantity({ name: "Arroz", quantity: { amount: 1, unit: "taza", scalable: true } }, 4, 2),
    "1/2 taza"
  );
  assert.equal(
    displayIngredientQuantity({ name: "Caldo", quantity: { amount: 600, unit: "ml", scalable: true } }, 4, 5),
    "750 ml"
  );
});

test("derives base and initial servings consistently", () => {
  assert.equal(getRecipeBaseServings(smokeRecipe), 4);
  assert.equal(getRecipeBaseServings({ recipe: { baseServings: 6, servings: 4 } }), 6);
  assert.equal(getInitialServings({ recipe: smokeRecipe, plannedMeal: { servings: 5 }, context: "week" }), 5);
  assert.equal(getInitialServings({ recipe: smokeRecipe, context: "catalog" }), 4);
});

test("a legacy dish keeps its explicit base even when a separate recipe is passed",()=>{
  assert.equal(getInitialServings({dish:{baseServings:2},recipe:{ingredients:[]}}),2);
});


test("formats small spoon measures, legacy fractions and concordance consistently", () => {
  assert.equal(displayIngredientQuantity({name:"Pimienta",quantity:{amount:0.125,unit:"cdta"}},1,1),"una pizca");
  assert.equal(displayIngredientQuantity({name:"Huevos",quantity:{amount:2,unit:"huevo"}},4,3),"1 1/2 huevos");
  assert.equal(displayIngredientQuantity({name:"Pollo",quantity:"1 pechuga"},1,2),"2 pechugas");
  assert.equal(displayIngredientQuantity({name:"Harina",quantity:"37.5 g"},1,1),"38 g");
});
