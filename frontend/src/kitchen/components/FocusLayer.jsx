import React, { useLayoutEffect, useRef, useState } from "react";

// Retain the last open sheet just for its exit. Its controls stop accepting input immediately.
export default function FocusLayer({ children }) {
  const last = useRef(null);
  const [leaving, setLeaving] = useState(false);
  useLayoutEffect(() => {
    if (children) {
      last.current = children;
      if (leaving) setLeaving(false);
    } else if (last.current && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLeaving(true);
      const timer = setTimeout(() => { last.current = null; setLeaving(false); }, 160);
      return () => clearTimeout(timer);
    } else last.current = null;
  }, [children, leaving]);
  if (!children && (!last.current || matchMedia("(prefers-reduced-motion: reduce)").matches)) return null;
  return <div className={"lf-focus-layer" + (!children ? " leaving" : "")} inert={!children ? "" : undefined}>
    {children || last.current}
  </div>;
}
