import { rebuildShoppingList } from "../src/kitchen/shoppingService.js";
import { randomUUID } from "node:crypto";
import { scheduleTimers, claimDue } from "../src/kitchen/cookingAlarms.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { Household } from "../src/kitchen/models/Household.js";
import { BitesTransaction } from "../src/kitchen/models/BitesTransaction.js";
import { KitchenShoppingList } from "../src/kitchen/models/KitchenShoppingList.js";
import { adminGrantBites, getBitesConfig } from "../src/kitchen/bitesService.js";
import { changeOccurrences } from "../src/kitchen/routes/shopping.js";

test("concurrent grants, replays, reductions and independent shopping counts", async t => {
  assert.equal(process.env.NODE_ENV, "test");
  const name = "hf_operations_" + new mongoose.Types.ObjectId();
  await mongoose.connect(`mongodb://127.0.0.1:${Number(process.env.TEST_MONGO_PORT || 27017)}/${name}?directConnection=true`);
  t.after(async () => {
    if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const actor = new mongoose.Types.ObjectId();
  const home = await Household.create({ name: "QA", ownerUserId: actor, freeBitesBalance: 480 });
  await t.test("paused timers reject stale writes and each deadline has a single worker", async () => {
    const device = randomUUID();
    const now = Date.now();
    const save = (revision, deadlines) => scheduleTimers(actor, home.id, { device, revision, deadlines }, now);
    await assert.rejects(save(1, [now + 9e7]), { status: 400 });
    await save(1, [now + 1]);
    await save(3, []);
    await save(2, [now + 2]);
    assert.equal(await claimDue(new Date(now + 3)), null);
    await save(4, [now + 20, now + 10]);
    const claims = await Promise.all([1,2].map(() => claimDue(new Date(now + 10))));
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(+(await claimDue(new Date(now + 22))).due, now + 20);
    assert.equal(await claimDue(new Date(now + 23)), null);
  });
  await getBitesConfig();
  await BitesTransaction.init();
  const adjust = (n, key) => adminGrantBites(home.id, n, "free", "QA adjustment", actor, key);
  const receipts = await Promise.all(["first-001","first-002","first-001"].map(key => adjust(15, key)));
  assert.equal(String(receipts[0].transaction.id), String(receipts[2].transaction.id));
  assert.equal((await Household.findById(home.id)).freeBitesBalance, 500);
  assert.equal((await BitesTransaction.find()).reduce((s,r)=>s+r.amount,0), 20);
  await assert.rejects(adjust(7, "first-001"), { statusCode: 409 });
  assert.equal((await adjust(-900, "remove-01")).applied, -500);
  assert.equal((await adjust(-900, "remove-02")).applied, 0);
  assert.equal((await Household.findById(home.id)).totalBitesSpent, 500);
  const week = new Date("2026-12-14");
  const list = await KitchenShoppingList.create({ householdId: home.id, weekStart: week,
    items: [{ displayName:"Ajo",canonicalName:"ajo",occurrences:1 },{displayName:"Pan",canonicalName:"pan"}] });
  const id = list.items[0].itemId;
  await Promise.all(Array.from({length:12}, () => changeOccurrences(home.id,week,id,1)));
  assert.equal(await changeOccurrences(actor,week,id,1),0);
  assert.equal((await KitchenShoppingList.findById(list.id)).items[0].occurrences,13);
  await changeOccurrences(home.id,week,id,-13);
  assert.deepEqual((await KitchenShoppingList.findById(list.id)).items.map(i=>i.canonicalName),["pan"]);

  await t.test("manual products keep their identity, quantity and purchase state after rebuilding",async()=>{
    const before = await KitchenShoppingList.findById(list.id);
    const pan = before.items[0];
    Object.assign(pan,{source:"manual",quantity:350,unit:"g",status:"purchased",purchasedBy:actor,occurrences:3});
    await before.save();
    for(let i=0;i<2;i++)await rebuildShoppingList(week,home.id);
    const after=(await KitchenShoppingList.findById(list.id)).items[0];
    assert.deepEqual([String(after.itemId),after.quantity,after.unit,after.status,String(after.purchasedBy),after.occurrences],
      [String(pan.itemId),350,"g","purchased",String(actor),3]);
  });

  await t.test("concurrent household increments survive a weekly rebuild",async()=>{
    const current=await KitchenShoppingList.findById(list.id);
    const extra=current.items.create({source:"manual",displayName:"Peras",canonicalName:"peras",occurrences:1});
    current.items.push(extra);
    await current.save();
    await Promise.all([rebuildShoppingList(week,home.id),...Array.from({length:15},()=>changeOccurrences(home.id,week,extra.itemId,1))]);
    const after=await KitchenShoppingList.findById(list.id);
    assert.equal(after.items.find(item=>String(item.itemId)===String(extra.itemId)).occurrences,16);
    assert.equal(after.pendingRebuild,undefined);
  });
});
