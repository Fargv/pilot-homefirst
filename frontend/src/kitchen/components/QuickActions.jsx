import React, { useState } from "react";
import { Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDialogFocus } from "../hooks/useDialogFocus.js";

export default function QuickActions({ label, create, planning }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useDialogFocus(open, close);
  const navigate = useNavigate();
  return <>
    <button className="dishes-fab" type="button" aria-label="Acciones rápidas"
      aria-expanded={open} onClick={() => setOpen(true)}><Plus /></button>
    {open && <div className="lf-dial-backdrop" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="Acciones rápidas" ref={ref}
        className="lf-dial" onClick={event => event.stopPropagation()}>
        <button type="button" onClick={() => { close(); create(); }}>{label}</button>
        {planning ? <button type="button" onClick={()=>navigate("/kitchen/platos")}>Mi Cocina</button> : <button type="button" onClick={() => navigate("/kitchen/semana", { state: { suggestMenu: true } })}>Planificar menú</button>}
        <button type="button" onClick={() => navigate("/kitchen/compra")}>Ir a la compra</button>
        <button type="button" onClick={close}>Cerrar</button>
      </div>
    </div>}
  </>;
}
