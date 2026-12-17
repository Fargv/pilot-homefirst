import test from "node:test";
import assert from "node:assert/strict";
import { localDay, shiftDay, mondayOf } from "./calendar.js";

test("local Monday at midnight agrees with the planner across Madrid clock changes", () => {
  const before = process.env.TZ;
  try {
    process.env.TZ = "Europe/Madrid";
    for (const iso of ["2026-03-30", "2026-10-26", "2027-01-04"]) {
      const now = new Date(iso + "T00:15:00");
      assert.equal(localDay(now), iso);
      assert.equal(mondayOf(localDay(now)), iso);
      assert.equal(mondayOf(shiftDay(iso, -1)), shiftDay(iso, -7));
    }
    process.env.TZ = "America/New_York";
    assert.equal(mondayOf("2026-12-14"), "2026-12-14");
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});
test("rejects normalized impossible dates and crosses years", () => {
  assert.equal(mondayOf("2026-02-29"), "");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
});
