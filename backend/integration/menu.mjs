import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import mongoose from "mongoose";
import { app } from "../src/index.js";
import { createToken } from "../src/kitchen/middleware.js";
import { KitchenUser } from "../src/kitchen/models/KitchenUser.js";
import { KitchenDish } from "../src/kitchen/models/KitchenDish.js";
import { KitchenShoppingList } from "../src/kitchen/models/KitchenShoppingList.js";
import { Household } from "../src/kitchen/models/Household.js";

test("personal and shared preferences, joint generation, scaling and household boundaries", async t => {
  assert.equal(process.env.NODE_ENV,"test");
  const name = "hf_menu_" + new mongoose.Types.ObjectId();
  await mongoose.connect(`mongodb://127.0.0.1:${Number(process.env.TEST_MONGO_PORT || 27017)}/${name}?directConnection=true`);
  t.after(async () => {
    if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const server = app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await once(server,"listening");
  const householdId = new mongoose.Types.ObjectId();
  const [a,b] = await KitchenUser.create(["owner","member"].map(role => ({role,username:role,displayName:role,householdId})));
  await Household.create({_id:householdId,name:"QA",ownerUserId:a.id,subscriptionPlan:"pro",subscriptionStatus:"active",
    dinnersEnabled:true,weeklySchedule:{version:1,lunchDays:["mon"],dinnerDays:["mon"]}});
  const [rice] = await KitchenDish.create([{name:"Arroz",householdId,ingredients:[{canonicalName:"arroz",displayName:"Arroz"}],
    recipe:{servings:4,ingredients:[{name:"Arroz",quantity:{amount:600,unit:"g"}}]}},
    {name:"Sopa",householdId,isDinner:true},{name:"Pasta",householdId}]);
  async function send(user,path,method,body) {
    const response = await fetch("http://127.0.0.1:"+server.address().port+"/api/kitchen"+path,{
      method,headers:{authorization:"Bearer "+createToken(user),"content-type":"application/json"},body:JSON.stringify(body)
    });
    const data = await response.json();
    return {status:response.status,...data};
  }
  const fav = "/household/favorites";
  const mark = {scope:String(householdId),ids:[rice.id],selected:true};
  assert.equal((await send(b,fav,"PUT",{...mark,scope:"another"})).status,403);
  await Promise.all([a,b].map(u=>send(u,fav,"PUT",mark)));
  assert.deepEqual((await send(b,fav,"GET")).ids,[rice.id]);
  assert.deepEqual((await send(a,fav,"PUT",{...mark,selected:false})).ids,[]);
  const prefs="/household/preferences/menu";
  const week="/weeks/2032-01-05";
  assert.equal((await send(b,prefs,"PUT",{scope:"home",avoid:["pasta"]})).status,403);
  assert.equal((await send(b,prefs,"PUT",{scope:"personal",avoid:["pasta"]})).status,200);
  assert.deepEqual((await send(b,prefs,"GET")).personal.avoid,["pasta"]);
  assert.equal((await send(a,prefs,"PUT",{scope:"home",likes:["arroz"]})).status,200);
  const proposal = await send(a,week+"/randomize","POST",{both:true});
  assert.equal(proposal.status,200,proposal.error);
  assert.equal(proposal.assignedCount,2,JSON.stringify(proposal.warnings));
  assert.equal(proposal.plan.days.find(d=>d.mealType==="lunch").mainDishId,rice.id);
  const checkAmount = async n => {
    const list = await KitchenShoppingList.findOne({householdId});
    assert.equal(list.items.find(i=>i.canonicalName==="arroz")?.quantity,n);
  };
  await checkAmount(300);
  const date = week+"/day/2032-01-05";
  for (const extraGuests of [2,4,0]) {
    const changed = await send(a,date,"PUT",{extraGuests});
    assert.equal(changed.status,200,changed.error);
    await checkAmount(150*(2+extraGuests));
  }
  await t.test("a failed rebuild survives reload and a retry is idempotent", async()=>{
    const db=mongoose.connection.db;
    // A real server-side validation error, isolated to the ephemeral integration database.
    assert.equal(db.databaseName,name);
    const collMod=KitchenShoppingList.collection.name;
    const path="/shopping/2032-01-05";
    await db.command({collMod,validator:{pendingRebuild:{$exists:true}}});
    try {
      const changed=await send(a,date,"PUT",{extraGuests:4});
      assert.equal(changed.status,200);
      assert.match(changed.warning,/lista de compra/);
      await checkAmount(300);
    } finally { await db.command({collMod,validator:{}}); }
    assert.equal((await send(b,path,"GET")).needsRebuild,true);
    for(let i=0;i<2;i++){
      const retry=await send(b,path+"/rebuild","POST",{});
      assert.equal(retry.needsRebuild,false);
      await checkAmount(900);
      assert.equal(retry.list.items.filter(i=>i.canonicalName==="arroz").length,1);
    }
    await send(a,date,"PUT",{extraGuests:0});
    await checkAmount(300);
  });
  const leftover = await send(a,date+"?mealType=dinner","PUT",{isLeftovers:true,leftoversSourceDate:"2032-01-05",leftoversSourceMealType:"lunch",leftoversSourceDishId:rice.id});
  assert.equal(leftover.status,200,leftover.error);
  await checkAmount(600);
  assert.equal((await send(a,date,"PUT",{mainDishId:null})).status,409);
  await checkAmount(600);
  assert.equal((await send(a,date+"?mealType=dinner","PUT",{isLeftovers:false})).status,200);
  await checkAmount(300);
  await send(a,prefs,"PUT",{scope:"home",allergens:["milk"]});
  assert.equal((await send(a,week+"/randomize","POST",{both:true,overwriteAll:true})).status,422);

  const path="/shopping/2032-01-05";
  const list=await send(a,path,"GET");
  const ingredient=list.pendingByCategory[0].items[0];
  const checked=await send(a,path+"/item","PUT",{itemId:ingredient.itemId,canonicalName:ingredient.canonicalName,status:"purchased"});
  const sessionId=checked.currentPurchaseSession.id;
  const store=(await send(b,"/shopping/stores","POST",{name:"Mi tienda"})).store;
  const endpoint="/shopping/purchase-sessions/"+sessionId+"/complete";
  const details={storeId:store._id,amount:14.11,issuer:"A11111111",aliases:[["arr","arroz"]],receiptDate:"2025-05-28"};
  assert.equal((await send(a,endpoint,"POST",{...details,receiptDate:"2025-02-31"})).status,400);
  await send(b,"/shopping/2032-01-12","GET");
  const restored=await send(a,path,"GET");
  assert.equal(restored.currentPurchaseSession?.id,sessionId);
  const responses=await Promise.all([a,b].map(user=>send(user,endpoint,"POST",details)));
  assert.equal(responses.filter(r=>r.ok).length,1);
  assert.equal(responses.filter(r=>r.status===404).length,1);
  const saved=await send(b,path,"GET");
  assert.equal(saved.purchasedByStoreDay[0].sessionAmount,14.11);
  assert.equal(saved.purchasedByStoreDay[0].receiptDate,"2025-05-28");
  assert.equal(saved.receiptPreferences.aliases.arr,"arroz");
  assert.equal(saved.receiptPreferences.issuers.A11111111,"Mi tienda");
  assert.equal(saved.currentPurchaseSession,null);
  assert.equal((await send(a,endpoint,"POST",details)).status,404);

  await t.test("unchecking an item does not void a recorded receipt",async()=>{
    const undone=await send(b,path+"/item","PUT",{itemId:ingredient.itemId,canonicalName:ingredient.canonicalName,status:"pending"});
    assert.equal(undone.status,200);
    assert.equal((await send(a,path,"GET")).budget.spent,14.11);
  });

  await t.test("offline edits enforce identity and preserve purchases on replay or conflict",async()=>{
    const change={itemId:ingredient.itemId,canonicalName:ingredient.canonicalName,
      status:"purchased",expectedStatus:"pending",offlineScope:b.id+"/"+householdId};
    const update=(user,body)=>send(user,path+"/item","PUT",body);
    assert.equal((await update(a,change)).status,403);
    assert.equal((await update(b,{...change,offlineScope:b.id+"/"+new mongoose.Types.ObjectId()})).status,403);
    assert.equal((await update(b,change)).status,200);
    assert.equal((await update(b,change)).unchanged,true);
    assert.equal((await update(b,{...change,status:"pending",expectedStatus:"purchased"})).status,409);
    assert.equal((await send(a,path,"GET")).budget.spent,14.11);
  });

  await t.test("two clients can open the same legacy list and edit the repaired row",async()=>{
    const url="/shopping/2032-02-02";
    await KitchenShoppingList.collection.insertOne({householdId,weekStart:new Date("2032-02-02T00:00:00Z"),
      createdAt:new Date(),updatedAt:new Date(),__v:0,
      items:[{canonicalName:"pan",displayName:"Pan",source:"manual",status:"pending"}]});
    const views=await Promise.all([a,b].map(user=>send(user,url,"GET")));
    for(const view of views) assert.equal(view.status,200);
    const itemId=views[0].list.items[0].itemId;
    assert.ok(itemId);
    assert.equal(views[1].list.items[0].itemId,itemId);
    assert.equal((await send(b,url+"/item","PUT",{itemId,canonicalName:"pan",status:"purchased"})).status,200);
    assert.equal((await send(a,url,"GET")).list.items[0].status,"purchased");
  });
});
