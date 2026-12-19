import test from "node:test";
import assert from "node:assert/strict";
import { currentMadridWeek, formatDateISO } from "./dates.js";

test("new households start the local Monday including summer time", () => {
  for (const [timestamp, expected] of [
    ["2026-12-20T22:59Z","2026-12-14"],
    ["2026-12-20T23:00Z","2026-12-21"],
    ["2026-06-21T22:00Z","2026-06-22"]
  ]) assert.equal(formatDateISO(currentMadridWeek(new Date(timestamp))),expected);
});
