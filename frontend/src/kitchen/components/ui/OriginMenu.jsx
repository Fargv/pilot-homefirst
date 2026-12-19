import React, { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

// Position using the trigger's real bounding box; fixed portal avoids clipping grids and sheets.
export default function OriginMenu({ anchor, onClose, children, className = "", role = "menu", label }) {
  const panel = useRef(null);
  useLayoutEffect(() => {
    if (!anchor || !panel.current) return;
    const node = panel.current;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      if (!anchor.isConnected || rect.bottom < 0 || rect.top > innerHeight) { onClose(); return; }
      const below = innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const upwards = below < Math.min(node.scrollHeight + 8, 320) && above > below;
      node.style.maxHeight = `${Math.max(100, upwards ? above : below)}px`;
      const height = Math.min(node.scrollHeight, parseFloat(node.style.maxHeight));
      node.style.left = `${Math.max(8, Math.min(rect.right - node.offsetWidth, innerWidth - node.offsetWidth - 8))}px`;
      node.style.top = `${Math.max(8, upwards ? rect.top - height - 4 : rect.bottom + 4)}px`;
      node.style.transformOrigin = upwards ? "bottom right" : "top right";
    };
    place(); node.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    const outside = event => { if (!node.contains(event.target) && !anchor.contains(event.target)) onClose(); };
    const keyboard = event => {
      if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); onClose(); anchor.focus(); }
      if (event.key === "Tab") { event.preventDefault(); onClose(); anchor.focus(); }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const items = Array.from(node.querySelectorAll("button:not(:disabled)"));
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      event.preventDefault(); items[next].focus();
    };
    document.addEventListener("pointerdown", outside); node.addEventListener("keydown", keyboard);
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    return () => { document.removeEventListener("pointerdown", outside); node.removeEventListener("keydown", keyboard); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); if (node.contains(document.activeElement) && anchor.isConnected) anchor.focus({ preventScroll: true }); };
  }, [anchor, onClose]);
  if (!anchor) return null;
  return createPortal(<div ref={panel} role={role} aria-label={label} className={`lf-origin-menu ${className}`} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>{children}</div>, anchor.closest(".kitchen-app") || document.body);
}
