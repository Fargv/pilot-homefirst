import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("push links stay on the app origin and preserve meal context", () => {
  const origin = "https://example.org";
  const worker = { URL, self: { location: { origin }, addEventListener() {} } };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), worker);
  assert.equal(worker.resolveNotificationUrl({ url: "/kitchen/compra" }), origin + "/kitchen/compra");
  for (const url of ["https://other.invalid", "//other.invalid", "javascript:void(0)", "blob:https://example.org/id"]) {
    assert.equal(worker.resolveNotificationUrl({ url, targetDate: "2026-12-17", mealType: "dinner" }),
      origin + "/kitchen/semana?date=2026-12-17&mealType=dinner");
  }
});
