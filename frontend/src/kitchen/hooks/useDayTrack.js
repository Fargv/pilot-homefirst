import { useEffect, useRef } from "react";

// Keep the horizontal track tied to the finger. A damped spring settles on
// the same card centre for swipes, day tabs and arrow navigation.
export function useDayTrack(track, active) {
  const frame = useRef(0);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  function stop() { cancelAnimationFrame(frame.current); }
  useEffect(() => stop, []);
  function settle(left, smooth) {
    const el = track.current;
    if (!active || !el) return false;
    stop();
    const target = Math.max(0, Math.min(left, el.scrollWidth-el.clientWidth));
    if (!smooth || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.scrollLeft = target;
      return true;
    }
    let previous = performance.now(), x = el.scrollLeft, velocity = 0;
    function tick(now) {
      const dt = Math.min((now-previous)/1000, .025);
      previous = now;
      velocity += ((target-x)*260-velocity*30)*dt;
      x += velocity*dt;
      el.scrollLeft = x;
      if (Math.abs(target-x)<.6 && Math.abs(velocity)<4) el.scrollLeft=target;
      else frame.current=requestAnimationFrame(tick);
    }
    frame.current=requestAnimationFrame(tick);
    return true;
  }
  function bind(index, count, go) {
    if (!active) return {};
    return {
      onPointerDown(e) {
        if (!e.isPrimary || e.button!==0) return;
        stop(); suppressClick.current=false;
        gesture.current={x:e.clientX,y:e.clientY,left:e.currentTarget.scrollLeft,index};
      },
      onPointerMove(e) {
        const g=gesture.current;
        if(!g || !e.isPrimary)return;
        const dx=e.clientX-g.x, dy=e.clientY-g.y;
        if(!g.drag && Math.abs(dy)>8 && Math.abs(dy)>Math.abs(dx)){gesture.current=null;return;}
        if(!g.drag && Math.abs(dx)<7)return;
        if(!g.drag){e.currentTarget.setPointerCapture(e.pointerId);g.drag=true;}
        e.currentTarget.scrollLeft=g.left-dx;
      },
      onPointerUp(e) {
        const g=gesture.current;gesture.current=null;
        if(!g?.drag)return;
        suppressClick.current=true;
        const dx=e.clientX-g.x;
        const offset=Math.abs(dx)>40?-Math.sign(dx):0;
        go(Math.max(-1,Math.min(count,g.index+offset)));
      },
      onPointerCancel(){const g=gesture.current;gesture.current=null;if(g?.drag)go(g.index);},
      onClickCapture(e){if(suppressClick.current){suppressClick.current=false;e.preventDefault();e.stopPropagation();}}
    };
  }
  return { settle, bind };
}
