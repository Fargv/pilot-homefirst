import test from "node:test";
import assert from "node:assert/strict";
import { alternatives, alternativePools } from "./alternatives.js";
import { getActiveSteps, progressLabelFor } from "../components/tour/guidedTourSteps.js";

const dishes = new Map([
  ["a", { name: "Arroz", recipe: { prepMinutes: 10, cookMinutes: 25, ingredients: [{name:"Salmón"}] } }],
  ["b", { name: "Ensalada", ingredients: [{displayName:"Tomate"}], recipe: { prepMinutes: 8, cookMinutes: 0 } }],
  ["c", { name: "Sin datos" }]
]);

test("alternativas respeta elegibilidad, tiempos conocidos y nombres con tilde", () => {
  const ids = ["a","b","c","missing"];
  assert.deepEqual(alternatives(ids, dishes, "time").map(d => d.name), ["Ensalada","Arroz"]);
  assert.deepEqual(alternatives(ids, dishes, "ingredient", " salmon ").map(d => d.name), ["Ensalada"]);
  assert.deepEqual(alternatives(["b"], dishes, "ingredient", "tomate"), []);
  assert.deepEqual(alternatives([], dishes, "taste"), []);
});

test("la guía breve tiene bienvenida y tres pistas sin obligar a modificar datos", () => {
  const steps = getActiveSteps({ quick: true });
  assert.equal(steps.length, 4);
  assert.equal(progressLabelFor(steps, 3), "3/3");
  assert.ok(steps.every(s => !s.completionEvent && !s.reward));
  assert.ok(getActiveSteps({}).some(s => s.id === "plan-pollo"));
});

test("agrupa variantes de boloñesa sin mezclar versiones vegetarianas",()=>{
  const map=new Map([["a",{name:"Pasta boloñesa"}],["b",{name:"Spaghetti Bolognese"}],["c",{name:"Pasta boloñesa vegetal"}]]);
  assert.equal(alternatives([...map.keys()],map,"taste").length,2);
});
test("manual search and unrestricted draw preserve meal, active state and random opt-outs", () => {
  const list = [
    {_id:"current",name:"Tortilla"}, {_id:"one",name:"Atún"}, {_id:"two",name:"Lasaña",allowRandom:false},
    {_id:"three",name:"Ensalada",isDinner:true}, {_id:"four",name:"Arroz",active:false}, {_id:"five",name:"Guiso",special:true}, {_id:"six",name:"Pan",sidedish:true}
  ];
  const dishes = new Map(list.map(d => [d._id,d])); dishes.set("alias", list[1]);
  const result = alternativePools(dishes,"current","lunch","atun");
  assert.deepEqual(result.own.map(d => d._id),["one"]);
  assert.deepEqual(result.random.map(d => d._id),["one"]);
  assert.deepEqual(alternativePools(dishes,"current","lunch").own.map(d => d._id),["one","two","five"]);
  assert.deepEqual(alternativePools(dishes,"current","dinner").random.map(d => d._id),["three"]);
});
