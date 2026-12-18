import test from "node:test";
import assert from "node:assert/strict";
import { parseChoices, rankDishes } from "./menuChoices.js";
import { leftoverServings } from "./servings.js";
import { consolidateDayIngredients } from "./utils/ingredientQuantities.js";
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
test("four servings become six with leftovers, then two without changing sides", () => {
  const day = { date:"2027-01-04",mainDishId:"a",servings:4 };
  const leftover = { date:"2027-01-04",mealType:"dinner",isLeftovers:true,leftoversSourceDate:day.date,leftoversSourceDishId:"a",servings:2 };
  function amount(name) {
    return { ingredients:[{canonicalName:name,displayName:name}], recipe:{servings:4,ingredients:[{name,quantity:{amount:600,unit:"g"}}]} };
  }
  const calculate = days => consolidateDayIngredients({day,mainDish:amount("patata"),sideDish:amount("arroz"),
    extraMainServings:leftoverServings(days).get(day)}).map(i=>i.quantity.amount);
  assert.deepEqual(calculate([day]),[600,600]);
  assert.deepEqual(calculate([day,leftover]),[900,600]);
  day.servings=2;
  assert.deepEqual(calculate([day]),[300,300]);
  assert.deepEqual(calculate([day,{...leftover,leftoversSourceDishId:"missing"}]),[300,300]);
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
