import {test} from "node:test";
import assert from "node:assert/strict";
import {learnReceipt,preferredReceiptMethod,resetReceiptLearning} from "./receiptLearning.js";
import {chooseReceiptRead} from "./receipt.js";

function memoryStorage(){
  const data=new Map();
  return {data,getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const reads=[{method:"gray",amount:2201,score:4,strong:false},{method:"native",amount:2278,score:4,strong:false}];
test("Confirmations learn only bounded local method counters, not receipt data",()=>{
  const storage=memoryStorage();
  for(let i=0;i<3;i++)learnReceipt(reads,"Aldi","22.78",storage);
  assert.equal(preferredReceiptMethod("Aldi",storage),"native");
  assert.equal(preferredReceiptMethod("Lidl",storage),null);
  const contents=[...storage.data.values()][0];
  assert.deepEqual(JSON.parse(contents),{Aldi:{gray:[0,3],native:[3,0],enhanced:[0,0]}});
  assert.ok(!contents.includes("2278"));
  for(let i=0;i<100;i++)learnReceipt(reads,"private shop name","22.78",storage);
  assert.ok(![...storage.data.values()][0].includes("private shop name"));
  assert.ok(JSON.parse([...storage.data.values()][0]).other.native[0]<=30);
  resetReceiptLearning(storage);
  assert.equal(storage.data.size,0);
});
test("A correction without a matching OCR reading is not learned; blocked storage is harmless",()=>{
  const storage=memoryStorage();
  learnReceipt(reads,"Aldi","22.79",storage);
  assert.equal(storage.data.size,0);
  assert.doesNotThrow(()=>learnReceipt(reads,"Aldi","22.78",{getItem(){throw Error()},setItem(){throw Error()}}));
});
test("Learned preferences never override corroborated or consensus totals",()=>{
  assert.equal(chooseReceiptRead(reads),"");
  assert.equal(chooseReceiptRead(reads,"native"),"22.78");
  assert.equal(chooseReceiptRead([{...reads[0],strong:true},reads[1]],"native"),"22.01");
  assert.equal(chooseReceiptRead([...reads,{...reads[0],method:"enhanced"}],"native"),"22.01");
  assert.equal(chooseReceiptRead(reads.map(r=>({...r,strong:true})),"native"),"");
});
