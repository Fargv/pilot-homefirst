import React, { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { MoreHorizontal } from "lucide-react";

const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)");
function subscribe(callback) {
  narrow.addEventListener("change", callback);
  return () => narrow.removeEventListener("change", callback);
}

export function useNarrowHeader() {
  return useSyncExternalStore(subscribe, () => narrow.matches, () => false);
}

export function HeaderMore({ children }) {
  const compact = useNarrowHeader();
  if (!compact) return children;
  return <details className="header-more" onBlur={event => {
    const menu = event.currentTarget;
    if (!menu.contains(event.relatedTarget)) {
      requestAnimationFrame(() => { if (!menu.contains(document.activeElement)) menu.open = false; });
    }
  }}>
    <summary aria-label="Más opciones"><MoreHorizontal size={20} /></summary>
    <div className="header-options" onClick={event => {
      if (event.target.closest("button")) event.currentTarget.parentElement.open = false;
    }}>{children}</div>
  </details>;
}

export function FixedMobileHeader({ children, planning = false }) {
  const compact = useNarrowHeader();
  const spacer = useRef(null);
  useLayoutEffect(() => {
    if (!compact || !spacer.current) return;
    const wrapper = spacer.current;
    const header = wrapper.firstElementChild;
    if (!header) return;
    const measure = () => wrapper.style.setProperty("--fixed-header-height", `${header.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [compact]);
  if (!compact) return children;
  return <div ref={spacer} className={`fixed-mobile-header-space${planning ? " is-planning" : ""}`}>{children}</div>;
}

export default function PageHeader({
  title,
  subtitle,
  leading,
  primaryAction,
  secondaryLeft,
  secondaryRight,
  footer,
  className = "",
  topRef,
  noCard = false,
  children,
}) {
  const hasControls = secondaryLeft != null || secondaryRight != null;
  const surfaceRef = useRef(null);
  const compact = useNarrowHeader();
  useLayoutEffect(() => {
    const node = surfaceRef.current;
    if (!node.matches(".kitchen-week-page-header,.shopping-header-card,.dishes-explorer-panel,.catalog-header")) return;
    const surface = node.closest(".kitchen-week-header") || node;
    const parents = [];
    for (let parent = surface.parentElement; parent; parent = parent.parentElement) parents.push(parent);
    const update = () => surface.classList.toggle("lf-glass", parents.some(parent => parent.scrollTop > 1));
    update();
    window.addEventListener("scroll", update, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", update, true);
      surface.classList.remove("lf-glass");
    };
  }, [compact, className]);
  const outerClass = noCard
    ? className || ""
    : `page-header${className ? ` ${className}` : ""}`;

  const header = (
    <div ref={surfaceRef} className={outerClass}>
      <div className="page-header-top" ref={topRef}>
        {leading ? <div className="page-header-leading">{leading}</div> : null}
        <div className="page-header-text">
          <h1 className="page-header-title">{title}</h1>
          {subtitle ? <p className="page-header-subtitle">{subtitle}</p> : null}
        </div>
        {primaryAction ? (
          <div className="page-header-primary-action">{primaryAction}</div>
        ) : null}
      </div>
      {hasControls ? (
        <div className="page-header-controls">
          {secondaryLeft ? (
            <div className="page-header-controls-left">{secondaryLeft}</div>
          ) : null}
          {secondaryRight ? (
            <div className="page-header-controls-right">{secondaryRight}</div>
          ) : null}
        </div>
      ) : null}
      {footer ? <div className="page-header-footer">{footer}</div> : null}
      {children}
    </div>
  );
  return /(?:^|\s)(?:dishes-explorer-panel|catalog-header|shopping-header-card)(?:\s|$)/.test(className)
    ? <FixedMobileHeader>{header}</FixedMobileHeader>
    : header;
}
