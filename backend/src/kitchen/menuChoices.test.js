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
