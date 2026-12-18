import { DURATION } from "../motion.js";
import { useLayoutEffect, useRef } from "react";

// Move only the highlight. Text and touch targets stay stationary.
export function usePillGlide(value) {
  const group = useRef(null);
  const previous = useRef(null);
  useLayoutEffect(() => {
    const active = group.current?.querySelector(".is-active");
    const from = previous.current;
    previous.current = active;
    if (!active || !from?.isConnected || active === from || !active.offsetWidth ||
        !active.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const delta = from.getBoundingClientRect().left - active.getBoundingClientRect().left;
    if (!delta) return;
    const motion = active.animate([
      { transform: `translateX(${delta}px) scaleX(${from.offsetWidth / active.offsetWidth})` },
      { transform: "none" }
    ], { duration: DURATION.normal, easing: "ease-out", pseudoElement: "::before" });
    return () => motion.cancel();
  }, [value]);
  return group;
}
