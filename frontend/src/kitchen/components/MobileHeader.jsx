import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import "./MobileHeader.css";

export function useMobileScreen() {
  const [mobile, setMobile] = useState(() => matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width: 767px)");
    const change = () => setMobile(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return mobile;
}

export function MobileSearch({value, onChange, label}) {
  return <label className="mh-search"><Search size={16}/><input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)} /></label>;
}

export default function MobileHeader({title, label, action, children}) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const bar = document.querySelector(".kitchen-ui-header");
    if (!bar) return;
    const update = () => ref.current?.style.setProperty("top", Math.max(0, bar.getBoundingClientRect().bottom) + "px");
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    window.addEventListener("scroll",update,{passive:true});
    update();
    return () => { observer.disconnect(); window.removeEventListener("scroll",update); };
  }, []);
  return <><div className="mh-spacer" aria-hidden="true"/>{createPortal(<header ref={ref} className="mh-header">
    <div className="mh-heading"><div>{label && <small>{label}</small>}<h1 key={title}>{title}</h1></div>{action}</div>
    {children}
  </header>,document.body)}</>;
}
