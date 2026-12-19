import React, { useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import OriginMenu from "./OriginMenu.jsx";

export default function OriginSelect({ value, options, onChange, label, placeholder = "Seleccionar", disabled }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const close = () => setOpen(false);
  return <div className="lf-origin-select">
    <button ref={trigger} type="button" className="ss-trigger" aria-label={`${label}: ${options.find(option => option.value === value)?.label || placeholder}`} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen(previous => !previous)}>
      <span>{options.find(option => option.value === value)?.label || placeholder}</span><ChevronDown size={16}/>
    </button>
    {open && <OriginMenu anchor={trigger.current} role="listbox" onClose={close} className="lf-origin-select-panel">
      {options.map(option => <button key={option.value} type="button" role="option" aria-selected={value === option.value} className="dfc-menuitem" onClick={() => { onChange(option.value); close(); trigger.current?.focus(); }}>
        <span>{option.label}{option.habitual ? <small> · Habitual</small> : null}</span>{value === option.value && <Check size={16}/>}
      </button>)}
    </OriginMenu>}
  </div>;
}
