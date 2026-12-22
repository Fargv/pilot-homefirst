import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, MoreHorizontal } from "lucide-react";
import ModalSheet from "./ui/ModalSheet.jsx";
import FocusLayer from "./FocusLayer.jsx";
import "./day-card-header.css";

export default function DayCardHeader({ label, planned, cook, members, editable, onCook, attendees, onAttendees, onMenu, menuOpen }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function choose(id) {
    setBusy(true);
    setError("");
    const result = await onCook(id);
    setBusy(false);
    if (result?.error) setError(result.error.message || "No se pudo guardar.");
    else setOpen(false);
  }
  return <div className="dc2-header lf-day-header" onClick={e => e.stopPropagation()}>
    <div className="lf-day-header-top">
      <h3>{label.replace(",", "")}</h3>
      <span className={"lf-day-seal" + (planned ? " planned" : "")} aria-label={planned ? "Día planificado" : "Día sin plato"}>{planned && <Check size={12}/>}</span>
      <button type="button" className="lf-day-menu" aria-label="Más acciones" aria-haspopup="menu" aria-expanded={menuOpen} onClick={onMenu}><MoreHorizontal size={19}/></button>
    </div>
    <div className="lf-day-header-values">
      <button type="button" disabled={!editable} onClick={() => setOpen(true)} aria-label="Cambiar quién cocina">
        <span>Cocina</span> <span className={cook ? "lf-day-value" : ""}>{cook?.displayName || "sin asignar"}</span><ChevronRight size={12}/>
      </button>
      <span aria-hidden="true">·</span>
      <button type="button" onClick={onAttendees} aria-label="Editar comensales"><span className="lf-day-value">{attendees} {attendees === 1 ? "persona" : "personas"}</span><ChevronRight size={12}/></button>
    </div>
    {createPortal(<FocusLayer>{open && <ModalSheet open title="¿Quién cocina?" onClose={() => !busy && setOpen(false)}>
      <div className="lf-day-cooks">
        {[{ id: null, displayName: "Sin asignar" }, ...members].map(person => <button type="button" key={person.id || person._id || "none"}
          disabled={busy} onClick={() => choose(person.id || person._id || null)}>{person.displayName}</button>)}
        {error && <p role="alert">{error}</p>}
      </div>
    </ModalSheet>}</FocusLayer>, document.body)}
  </div>;
}
