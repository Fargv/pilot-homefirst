// A scheduled confirmation can run at most once and is cancelled on release.
export const HOLD_CONFIRM_MS = 1500;
export function createHoldConfirmation({confirm, change=()=>{}, delay=HOLD_CONFIRM_MS, schedule=setTimeout, unschedule=clearTimeout}) {
  let timer=null;
  let completed=false;
  return {
    start() {
      if(timer!==null || completed)return false;
      change(true);
      timer=schedule(()=>{
        timer=null;completed=true;change(false);confirm();
      },delay);
      return true;
    },
    release() {
      if(timer!==null){unschedule(timer);timer=null;change(false);}
      const result=completed;completed=false;return result;
    },
    get completed(){return completed;}
  };
}
