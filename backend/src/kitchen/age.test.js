import test from "node:test";
import assert from "node:assert/strict";
import {isOldEnough} from "./age.js";
test("Sixteenth birthday uses Madrid midnight and valid calendar dates",()=>{
  const now=new Date("2026-12-17T23:01Z");
  for(const date of ["2010-12-19","2009-01-01","2010-02-29",undefined]) assert.equal(isOldEnough(2010,date,now),false);
  assert.ok(isOldEnough(2010,"2010-12-18",now));
  assert.ok(isOldEnough(2009,null,now));
  assert.ok(!isOldEnough(2011,null,now));
});
