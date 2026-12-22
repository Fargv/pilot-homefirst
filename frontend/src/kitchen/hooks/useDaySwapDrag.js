import { useEffect, useRef } from "react";

/** Drag only by the explicit handle; calendar dates stay fixed, meal contents swap via the existing confirmation. */
export function useDaySwapDrag({ canDrop, onDrop }) {
  const drag = useRef(null);
  const suppressClick = useRef(0);
  const callbacks = useRef({ canDrop, onDrop });
  callbacks.current = { canDrop, onDrop };
  const clear = () => {
    const state = drag.current;
    if (!state) return;
    cancelAnimationFrame(state.frame);
    state.ghost?.remove();
    state.card.classList.remove("lf-swap-origin");
    state.target?.classList.remove("lf-swap-target");
    drag.current = null;
  };
  useEffect(() => clear, []);
  return key => ({
    onPointerDown(event) {
      if (event.button !== 0 || !event.isPrimary) return;
      const card = event.currentTarget.closest("[data-swap-day]");
      if (!card) return;
      clear();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { key, card, x: event.clientX, y: event.clientY, prevX: event.clientX, pointerId: event.pointerId };
    },
    onPointerMove(event) {
      const state = drag.current;
      if (!state || state.pointerId !== event.pointerId) return;
      const dx = event.clientX - state.x, dy = event.clientY - state.y;
      if (!state.ghost && Math.hypot(dx, dy) < 7) return;
      if (!state.ghost) {
        const rect = state.card.getBoundingClientRect();
        state.ghost = state.card.cloneNode(true);
        state.ghost.removeAttribute("id"); state.ghost.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
        state.ghost.inert = true; state.ghost.setAttribute("aria-hidden", "true");
        state.ghost.classList.add("lf-swap-ghost");
        Object.assign(state.ghost.style, { position: "fixed", left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: 0 });
        (state.card.closest(".kitchen-app") || document.body).append(state.ghost); state.card.classList.add("lf-swap-origin");
      }
      const tilt = Math.max(-5, Math.min(5, (event.clientX - state.prevX) * .35)); state.prevX = event.clientX;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      cancelAnimationFrame(state.frame);
      const x = event.clientX, y = event.clientY;
      state.frame = requestAnimationFrame(() => {
        state.ghost.style.transform = `translate3d(${dx}px,${dy}px,0) rotate(${reduce ? 0 : tilt}deg)`;
        const hit = document.elementFromPoint(x,y)?.closest("[data-swap-day], [data-swap-tab]");
        const target = hit?.dataset.swapDay || hit?.dataset.swapTab;
        const valid = target && target !== key && callbacks.current.canDrop(target);
        if (state.target !== hit || !valid) { state.target?.classList.remove("lf-swap-target"); state.target = null; state.targetKey = null; }
        if (valid) { state.target = hit; state.targetKey = target; hit.classList.add("lf-swap-target"); }
      });
    },
    onPointerUp(event) {
      const state = drag.current;
      if (!state) return;
      const hadDrag = Boolean(state.ghost);
      const hit = document.elementFromPoint(event.clientX,event.clientY)?.closest("[data-swap-day], [data-swap-tab]");
      const target = hit?.dataset.swapDay || hit?.dataset.swapTab;
      clear();
      if (!hadDrag) return;
      // Suppress the click synthesized after a real drag (not keyboard activation).
      suppressClick.current = performance.now() + 350;
      if (target && target !== key && callbacks.current.canDrop(target)) callbacks.current.onDrop(key, target);
    },
    onPointerCancel: clear,
    onLostPointerCapture: clear,
    onClickCapture(event) { if (event.detail && performance.now() < suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = 0; } },
  });
}
