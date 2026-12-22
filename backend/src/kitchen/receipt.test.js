import test from "node:test";
import assert from "node:assert/strict";
import {preferences,reviewedReceipt} from "./receipt.js";

test("Only accept reviewed receipt metadata and bounded aliases",()=>{
  for(const input of [{receiptDate:"2025-02-29"},{issuer:"https://example.org"},{aliases:[["$bad","pan"]]}])assert.throws(()=>reviewedReceipt(input));
  const result=reviewedReceipt({receiptDate:"2025-12-01",photo:"data:",text:"raw"});
  assert.deepEqual(Object.keys(result),["receiptDate","issuer","aliases"]);
});
test("Learn the last choice in the household and skip repeated prompts",()=>{
  const entries=[{amount:null,storeId:"1",issuer:"A11111111",aliases:[["bag","pan"]]},{amount:null,storeId:"2",aliases:[["bag","arroz"]]}];
  const result=preferences(entries,new Map([["1","Tienda"]]));
  assert.equal(result.hideAmount,true);
  assert.deepEqual(result.recent,["1"]);
  assert.equal(result.issuers.A11111111,"Tienda");
  assert.equal(result.aliases.bag,"pan");
});
