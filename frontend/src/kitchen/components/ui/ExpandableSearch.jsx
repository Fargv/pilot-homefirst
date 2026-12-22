import React, { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";

export default function ExpandableSearch({ value = "", onChange, label = "Buscar", placeholder = label, alwaysVisible = false }) {
  const [expanded, setExpanded] = useState(Boolean(value));
  const search = useRef(null);
  const trigger = useRef(null);
  const open = expanded || Boolean(value);
  useEffect(() => { if (expanded) search.current?.focus(); }, [expanded]);
  const close = () => { onChange(""); setExpanded(false); requestAnimationFrame(() => trigger.current?.focus()); };
  return <div className={`lf-expand-search${open && !alwaysVisible ? " is-expanded" : ""}`}>
    <button ref={trigger} type="button" className="phdr-icon-btn lf-search-trigger" aria-label={label} aria-expanded={open} onClick={() => setExpanded(true)} hidden={alwaysVisible || open}><Search size={20}/></button>
    {(alwaysVisible || open) && <div className="lf-search-field phdr-search-wrap"><Search className="phdr-search-icon" size={18} aria-hidden="true"/>
      <input ref={search} className="phdr-search-input" type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); close(); } }}/>
      <button hidden={alwaysVisible && !value} type="button" className="phdr-icon-btn lf-search-cancel" onClick={close} aria-label="Cancelar búsqueda"><X size={18}/></button>
    </div>}
  </div>;
}
