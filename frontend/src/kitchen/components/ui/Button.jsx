import React, { forwardRef, useLayoutEffect, useRef } from "react";
import "./action-button.css";

const variantClass = { primary: "", tint: "", secondary: "-secondary", ghost: "-ghost", danger: "-danger", destructive: "-danger" };

export default forwardRef(function Button({ children, type = "button", variant = "primary", className = "", keepLayout = false, loading = false, disabled, ...props }, ref) {
  const element = useRef(null);
  const size = useRef(null);
  const busy = loading || props["aria-busy"] === true;
  useLayoutEffect(() => {
    const button = element.current;
    if (busy && size.current) {
      button.style.inlineSize = size.current.width + "px";
      button.style.blockSize = size.current.height + "px";
      return () => { button.style.removeProperty("inline-size"); button.style.removeProperty("block-size"); };
    }
    const observer = new ResizeObserver(() => {
      if (button.offsetWidth) size.current = { width: button.offsetWidth, height: button.offsetHeight };
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, [busy]);
  const base = keepLayout ? "" : "kitchen-ui-button " + (variantClass[variant] ? "kitchen-ui-button" + variantClass[variant] : "");
  return <button {...props} type={type} ref={node => {
    element.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  }} className={`${base} ${className}`.trim()} data-lf-action={variant}
    aria-busy={busy || undefined} disabled={disabled || loading}>{children}</button>;
});
