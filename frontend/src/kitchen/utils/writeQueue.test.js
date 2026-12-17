import test from "node:test";
import assert from "node:assert/strict";
import { createWriteQueue } from "./writeQueue.js";

test("rapid shopping edits run in order even when one fails", async () => {
  const events = [];
  const save = createWriteQueue();
  const first = save(async () => {
    await new Promise(resolve => setTimeout(resolve, 5));
    events.push("a");
  });
  const bad = save(() => { events.push("b"); throw new Error("offline"); });
  const last = save(() => events.push("c"));
  await assert.rejects(bad, /offline/);
  await Promise.all([first, last]);
  assert.deepEqual(events, ["a", "b", "c"]);
});

test("changing household discards unsent edits while navigation can await outstanding writes", async () => {
  const save = createWriteQueue();
  const events = [];
  save(() => events.push(1));
  await save.drain();
  save(() => events.push(2));
  save.close();
  await save.drain();
  assert.deepEqual(events, [1]);
});
