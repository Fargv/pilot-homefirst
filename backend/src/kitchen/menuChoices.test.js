import test from "node:test";
import assert from "node:assert/strict";
import { parseChoices, rankDishes } from "./menuChoices.js";
import { aggregatePlanIngredients } from "./shoppingService.js";
import { setLeftovers } from "./leftovers.js";

import { estimateLine, estimateBasket } from "./pricing.js";

const dishes = [{ _id:"1",name:"Atún",scope:"household", recipe:{cookMinutes:12} },
  { _id:"2",name:"Sopa",sourcePackId:"pack" }];
test("choices filter by scope, recipe, pack and unverified evidence before scoring", () => {
  const profile = parseChoices({ minutes:15, likes:["atún"] });
  assert.equal(rankDishes(dishes,[profile])[0].dish.name,"Atún");
  assert.equal(rankDishes(dishes,[{avoid:["atun"]}],{myDishesOnly:true}).length,0);
  assert.equal(rankDishes(dishes,[],{packId:"pack"})[0].dish.name,"Sopa");
  assert.equal(rankDishes(dishes,[{allergens:["milk"]}]).length,0);
  assert.deepEqual(rankDishes(dishes,[],{},"a"),rankDishes([...dishes].reverse(),[],{},"a"));
  assert.equal(rankDishes(dishes,[],{favorites:["2"]})[0].dish.name,"Sopa");
  const noOven = parseChoices({equipmentToAvoid:["Horno"]});
  assert.equal(rankDishes([{name:"Pollo",recipe:{steps:[{text:"Precalienta el horno"}]}}],[noOven]).length,0);
  assert.throws(()=>parseChoices({minutes:-1}));
});
test("leftover snapshots never provide ingredients, dishes or a cooking assignment", () => {
  const day = { date:new Date("2027-01-04"),mainDishId:"a",sideDishId:"b",cookUserId:"c",includeMainIngredients:true,ingredientOverrides:[{}] };
  const source = {date:"2027-01-04",mealType:"lunch",mainDishId:"a".repeat(24),dishName:"Tortilla"};
  assert.ok(setLeftovers(day,{leftoverSources:[source,{...source,date:"2026-12-29",mealType:"dinner"}],leftoverText:"",leftoverPortion:"2"}));
  assert.equal(day.leftoverSources.length,2);
  assert.equal(day.mainDishId,null);
  assert.equal(day.sideDishId,null);
  assert.equal(day.cookUserId,null);
  assert.equal(day.includeMainIngredients,false);
  assert.equal(day.includeSideIngredients,false);
  assert.deepEqual(day.ingredientOverrides,[]);
  assert.equal(setLeftovers(day,{leftoverSources:[{...source,mealType:"dinner"}],leftoverText:""}),false);
  assert.ok(setLeftovers(day,{leftoverSources:[],leftoverText:"  sopa + pan  "}));
  assert.equal(day.leftoverText,"  sopa + pan  ");
});
test("unquoted food stays unknown and package price stays separate from consumption", async () => {
  const line = {amount:750,unit:"g"};
  assert.deepEqual(estimateLine(line,{size:500,cents:150,unit:"g",currency:"EUR"}),
    {packs:2,consumedCents:225,checkoutCents:300,remainder:250,currency:"EUR"});
  assert.equal((await estimateBasket([line],{currency:"EUR",country:"ES"})).missing,1);
});

test("plato de alcachofas para 1, 2 y 4 personas coincide en compra, receta y cocina", async () => {
  const { displayIngredientQuantity, stepText } = await import("../../../frontend/src/kitchen/utils/recipeScaling.js");
  const { readScaledIngredientQuantity } = await import("./utils/ingredientQuantities.js");
  for (const n of [1,2,4]) {
    for (const [name,amount,unit,scalable] of [["Jamón",150,"g",true],["Burrata",2,"ud",true],["Aceite de oliva",3,"cdas",false],["Limón",1,"ud",false],["Pimienta",0.5,"cdta",false]]) {
      const item = { name,quantity:{amount,unit,scalable} };
      const q = readScaledIngredientQuantity(item,{recipe:{baseServings:4}},{attendeeIds:Array(n).fill("a"),servings:4});
      assert.equal(q.amount,amount*n/4);
      const display = displayIngredientQuantity(item,4,n);
      assert.equal(parseFloat(display),q.amount);
      if (name.startsWith("Aceite")) assert.equal(stepText({text:"Calienta 2 cdas de aceite 3 minutos."},[item],4,n),"Calienta "+display+" de aceite 3 minutos.");
    }
  }
});

test("leftover dinners never increase the shopping quantities of the original meal", () => {
  const lunch = {date:"2026-12-21", mealType:"lunch", mainDishId:"a", servings:4};
  const dish = { ingredients:[{canonicalName:"patata",displayName:"Patata"}],
    recipe:{servings:4,ingredients:[{name:"Patata",quantity:{amount:600,unit:"g"}}]} };
  const catalog = new Map([["a",dish]]);
  const dinner = {date:lunch.date, mealType:"dinner", isLeftovers:true, mainDishId:"a",
    leftoversSourceDate:lunch.date, leftoversSourceDishId:"a", servings:2, includeMainIngredients:true};
  const original = aggregatePlanIngredients([lunch],catalog);
  assert.equal(original.size,1);
  assert.deepEqual(aggregatePlanIngredients([lunch,dinner],catalog),original);
  assert.deepEqual(aggregatePlanIngredients([lunch,{...dinner,mainDishId:null,leftoverText:"Pizza"}],catalog),original);
  assert.equal(aggregatePlanIngredients([dinner],catalog).size,0);
});
