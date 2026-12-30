import React from "react";
import "./glass.css";

export default React.forwardRef(function GlassSurface({ as: Element = "div", enabled = true, className = "", ...props }, ref) {
  return <Element ref={ref} {...props} className={enabled ? `${className} lf-glass` : className} />;
});
