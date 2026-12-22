import ActionButton from "./ui/Button.jsx";
import React, { useEffect, useRef, useState } from "react";

// Rendered inside the named confirmation dialog. Keyboard users can confirm directly.
export default function ConfirmHold({busy,confirm}) {
  const timer=useRef(null);
  const locked=useRef(false);
  const [holding,setHolding]=useState(false);
  const cancel=()=>{
    clearTimeout(timer.current);
    timer.current=null;
    setHolding(false);
  };
  useEffect(()=>{
    window.addEventListener("blur",cancel);
    return ()=>{clearTimeout(timer.current);window.removeEventListener("blur",cancel);};
  },[]);
  useEffect(()=>{ if (busy) cancel(); },[busy]);
  const finish=async ()=>{
    if (busy || locked.current) return;
    locked.current=true;
    cancel();
    try { await confirm(); } finally { locked.current=false; }
  };
  return <div className="lf-danger-actions">
    <ActionButton keepLayout variant="destructive" type="button" className="kitchen-button danger lf-hold" disabled={busy}
      data-holding={holding} onPointerDown={event=>{
        if(event.button!==0 || !event.isPrimary || timer.current) return;
        setHolding(true);
        timer.current=setTimeout(()=>{navigator.vibrate?.(20);void finish();},900);
      }}
      onPointerMove={event=>{
        if(!timer.current) return;
        const r=event.currentTarget.getBoundingClientRect();
        if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) cancel();
      }}
      onContextMenu={e=>e.preventDefault()} onBlur={cancel}
      onPointerLeave={cancel} onPointerCancel={cancel} onPointerUp={cancel}
      onKeyDown={e=>{if(e.repeat)e.preventDefault();}}
      onClick={e=>{if(e.detail===0)void finish();}}>
      {holding ? "Mantén para eliminar…" : "Mantén para eliminar"}
    </ActionButton>
    <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" disabled={busy} onClick={finish}>Confirmar eliminación</ActionButton>
  </div>;
}
