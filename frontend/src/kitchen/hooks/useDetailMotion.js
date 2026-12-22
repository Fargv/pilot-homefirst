import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

const parts = [
  [".dc2-dish-hero,.dfc-initial,.pk2-cover-img,.pk2-cover-initial", ".rc-title-row > .category-thumbnail,.pk2-modal-cover .pk2-cover-img,.pk2-modal-cover .pk2-cover-initial"],
  [".dc2-dish-name,.dfc-name,.pk2-title", ".rc-title-row h2,.pk2-modal-title"]
];
const names = ["detail-art", "detail-title"];
const motionOff = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useDetailMotion() {
  const origin = useRef(null);
  const running = useRef(null);
  useEffect(() => () => running.current?.stop(), []);

  function transition(card, update, opening) {
    running.current?.stop();
    if (opening) origin.current = card;
    const source = origin.current;
    const detail = () => document.querySelector(".rc-dialog,.pk2-modal");
    const layer = () => document.querySelector(".rc-shade,.pk2-modal-overlay");
    if (motionOff() || !source?.isConnected) { update(); return; }
    if (!document.startViewTransition) {
      if (opening) {
        flushSync(update);
        layer()?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      } else {
        const fade = layer()?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
        if (fade) { fade.onfinish = update; running.current = { stop: () => fade.cancel() }; }
        else update();
      }
      return;
    }
    const root = document.documentElement;
    const restored = [];
    function set(el, property, value) {
      if (!el) return;
      const previous = el.style.getPropertyValue(property);
      el.style.setProperty(property, value);
      restored.push(() => previous ? el.style.setProperty(property, previous) : el.style.removeProperty(property));
    }
    function endpoints(inDetail) {
      return parts.map(([from,to], i) => {
        if (inDetail) return detail()?.querySelector(to);
        const back = source.querySelector('.lf-flip-back[aria-hidden="false"]');
        if (back && i === 1) return back.querySelector("h3,h4") || source.querySelector(from);
        return source.querySelector(from);
      });
    }
    const from = endpoints(!opening);
    const rects = from.map(el => el?.getBoundingClientRect());
    root.classList.add("lf-detail-motion");
    from.forEach((el,i) => set(el, "view-transition-name", names[i]));
    let active = true;
    const vt = document.startViewTransition(() => {
      if (!active) return;
      from.forEach(el => set(el, "view-transition-name", "none"));
      flushSync(update);
      const to = endpoints(opening);
      to.forEach((el,i) => {
        if (!el) return;
        set(el, "view-transition-name", names[i]);
        const end = el.getBoundingClientRect(), start = rects[i];
        if (!end.width || !end.height || !start?.width || !start.height) return;
        set(root, "--" + names[i] + "-from", `translate(${start.x}px,${start.y}px) scale(${start.width/end.width},${start.height/end.height})`);
        set(root, "--" + names[i] + "-to", `translate(${end.x}px,${end.y}px)`);
      });
      if (opening) from.forEach(el => set(el, "visibility", "hidden"));
    });
    function clean() {
      if (!active) return;
      active = false;
      restored.reverse().forEach(fn => fn());
      root.classList.remove("lf-detail-motion");
      running.current = null;
    }
    running.current = { stop() { vt.skipTransition(); clean(); } };
    vt.finished.then(clean, clean);
  }
  return {
    openDetail: (source, update) => transition(source, update, true),
    closeDetail: update => transition(origin.current, update, false)
  };
}
