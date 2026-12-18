import React, { useEffect, useRef, useState } from "react";

export default function HoldConfirm({ busy, confirm }) {
  const timer = useRef(null);
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const cancel = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("blur", cancel);
    };
  }, []);
  return <button type="button" className="kitchen-button danger lf-hold" disabled={busy}
    data-holding={holding} onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary || armed) return;
      setHolding(true);
      timer.current = setTimeout(() => { setHolding(false); setArmed(true); }, 850);
    }}
    onPointerLeave={cancel} onPointerCancel={cancel} onPointerUp={cancel}
    onKeyDown={event => { if (event.repeat) event.preventDefault(); }}
    onBlur={() => { cancel(); setArmed(false); }}
    onClick={() => {
      if (busy) return;
      if (armed) confirm();
      else setArmed(true);
    }}>
    {busy ? "Eliminando…" : armed ? "Confirmar eliminación" : "Mantén para eliminar"}
  </button>;
}
