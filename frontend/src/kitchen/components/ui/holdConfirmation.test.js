import test from "node:test";
import assert from "node:assert/strict";
import {createHoldConfirmation,HOLD_CONFIRM_MS} from "./holdConfirmation.js";

function fixture(){
  let time=0, id=0, confirmed=0;
  const jobs=new Map(), changes=[];
  const hold=createHoldConfirmation({
    confirm:()=>confirmed++,change:active=>changes.push(active),
    schedule:(fn,delay)=>{jobs.set(++id,{fn,at:time+delay});return id;},
    unschedule:job=>jobs.delete(job)
  });
  return { hold, changes, count:()=>confirmed, advance(ms){time+=ms;for(const [id,job] of jobs)if(job.at<=time){jobs.delete(id);job.fn();}} };
}
test("a tap or release before 1.5 seconds never confirms",()=>{
  const f=fixture();
  f.hold.start();f.advance(HOLD_CONFIRM_MS-1);
  assert.equal(f.hold.release(),false);f.advance(5000);
  assert.equal(f.count(),0);assert.deepEqual(f.changes,[true,false]);
});
test("confirmation runs exactly once while held; a new hold needs a new gesture",()=>{
  const f=fixture();assert.equal(f.hold.start(),true);
  assert.equal(f.hold.start(),false);
  f.advance(HOLD_CONFIRM_MS);assert.equal(f.count(),1);
  assert.equal(f.hold.start(),false);f.advance(5000);assert.equal(f.count(),1);
  assert.equal(f.hold.release(),true);
  f.hold.start();f.advance(HOLD_CONFIRM_MS);assert.equal(f.count(),2);
});
test("cancellation makes a new hold start from zero",()=>{
  const f=fixture();f.hold.start();f.advance(1000);f.hold.release();
  f.hold.start();f.advance(500);assert.equal(f.count(),0);
  f.advance(1000);assert.equal(f.count(),1);
});
