// Run only against an isolated local replica set, with NODE_ENV=test.
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import mongoose from "mongoose";
import { app } from "../src/index.js";
import { createToken } from "../src/kitchen/middleware.js";
import { KitchenUser } from "../src/kitchen/models/KitchenUser.js";
import { KitchenWeekPlan } from "../src/kitchen/models/KitchenWeekPlan.js";
import { KitchenSwap } from "../src/kitchen/models/KitchenSwap.js";
import { KitchenAuditLog } from "../src/kitchen/models/KitchenAuditLog.js";

test("turns, authorisation, race conditions and persistence over HTTP", async t => {
  assert.equal(process.env.NODE_ENV, "test");
  const port = Number(process.env.TEST_MONGO_PORT || 27017);
  const dbName = "hf_swap_test_" + new mongoose.Types.ObjectId();
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${dbName}?directConnection=true`, { serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const householdId = new mongoose.Types.ObjectId();
  const [a, b, owner, other] = await KitchenUser.create(["a","b","owner","other"].map(username => ({
    username, displayName: username, role: username === "owner" ? "owner" : "member",
    householdId: username === "other" ? new mongoose.Types.ObjectId() : householdId
  })));
  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, 4);
  const api = `http://127.0.0.1:${server.address().port}/api`;
  for (const [member, email, globalRole, status] of [
    [a, "admin@admin.com", null, 403],
    [other, "ops@example.invalid", "diod", 200]
  ]) {
    await KitchenUser.updateOne({ _id: member.id }, { email, passwordHash, globalRole });
    const login = await fetch(api + "/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password })
    });
    assert.equal(login.status, 200);
    const session = await login.json();
    assert.equal(session.user.globalRole, globalRole);
    assert.equal((await KitchenUser.findById(member.id)).globalRole, globalRole);
    const guarded = await fetch(api + "/admin/monetization-config", { headers: { Authorization: "Bearer " + session.token } });
    assert.equal(guarded.status, status);
  }
  await KitchenUser.updateOne({ _id: other.id }, { globalRole: null });
  const post = async (user, body, path = "") => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/kitchen/swaps${path}`, {
      method: "POST", headers: { "Content-Type": "application/json", ...(user && { Authorization: "Bearer " + createToken(user) }) },
      body: JSON.stringify(body)
    });
    return { status: response.status, ...await response.json() };
  };
  const request = { weekStart: "2026-12-14", fromDate: "2026-12-14", toDate: "2026-12-15", toUserId: b.id };
  assert.equal((await post(null, request)).status, 401);
  assert.equal((await post(a, request)).status, 409);
  for (const change of [{ toDate: "2026-12-21" }, { toDate: "2026-02-31" }, { toUserId: other.id }, { toUserId: a.id }]) {
    assert.equal((await post(a, { ...request, ...change })).status, 400);
  }
  const plan = await KitchenWeekPlan.create({ householdId, weekStart: request.weekStart, days: [
    { date: request.fromDate, mealType: "dinner", cookUserId: owner.id },
    { date: request.fromDate, cookUserId: a.id }, { date: request.toDate, cookUserId: b.id }
  ] });
  const results = await Promise.all([post(a, request), post(a, request)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201,409]);
  const id = results.find(r => r.ok).swap._id;
  const resolve = (user, action = "accept") => post(user, {}, `/${id}/${action}`);
  assert.equal((await resolve(other)).status, 404);
  assert.equal((await resolve(a)).status, 403);
  assert.equal((await resolve(b, "force")).status, 403);
  await KitchenWeekPlan.updateOne({ _id: plan.id }, { "days.1.cookUserId": owner.id });
  assert.equal((await resolve(b)).status, 409);
  assert.equal((await KitchenSwap.findById(id)).status, "pending");
  await KitchenWeekPlan.updateOne({ _id: plan.id }, { "days.1.cookUserId": a.id });
  const race = await Promise.all([resolve(b), resolve(owner, "force")]);
  assert.deepEqual(race.map(r => r.status).sort(), [200,409]);
  assert.equal((await resolve(owner, "force")).status, 409);
  assert.equal((await resolve(b, "reject")).status, 409);
  assert.equal((await KitchenSwap.findById(id)).status, "accepted");
  assert.equal(await KitchenAuditLog.countDocuments({ action: "swap_applied" }), 1);
  assert.deepEqual((await KitchenWeekPlan.findById(plan.id)).days.map(day => String(day.cookUserId)), [owner.id,b.id,a.id]);
});
