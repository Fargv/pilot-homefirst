import test from "node:test";
import assert from "node:assert/strict";
import {priceTable,publicPack} from "./catalogDisplay.js";
test("la misma recarga tiene una referencia única, independiente del pago directo",()=>{
  const table=priceTable([{bitesAmount:300,price:4.99},{bitesAmount:300,price:9,active:false}]);
  for(const priceBasic of [5.97,6.99]){
    const pack=publicPack({entitlement:{bitesCost:300,priceBasic},title:"Diabetes y control glucémico",description:"Reduce la inflamación"},table);
    assert.equal(pack.reference,499);
    assert.equal(pack.entitlement.priceBasic,priceBasic);
    assert.doesNotMatch(pack.title+pack.description,/diabetes|inflama/i);
  }
  assert.equal(table.get(250),undefined);
  assert.equal(priceTable([{bitesAmount:300,price:5},{bitesAmount:300,price:6}]).get(300),null);
});
