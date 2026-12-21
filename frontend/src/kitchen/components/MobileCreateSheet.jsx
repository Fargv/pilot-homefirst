import React from "react";
import { createPortal } from "react-dom";
import { useDialogFocus } from "../hooks/useDialogFocus.js";

export default function MobileCreateSheet({ title, name, onNameChange, onSave, onClose, saving, error, children }) {
  const ref = useDialogFocus(true, saving ? null : onClose);
  return createPortal(
    <div className="mc-sheet-backdrop" onClick={saving ? undefined : onClose}>
      <section ref={ref} className="mc-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        onClick={event => event.stopPropagation()}>
        <h2>{title}</h2>
        <form onSubmit={onSave}>
          <label>Nombre<input className="kitchen-input" required value={name} onChange={onNameChange} /></label>
          {children}
          {error && <p role="alert">{error}</p>}
          <div className="mc-sheet-actions">
            <button type="button" disabled={saving} onClick={onClose}>Cancelar</button>
            <button type="submit" disabled={saving || !name.trim()}>{saving ? "Guardando…" : "Crear"}</button>
          </div>
        </form>
      </section>
    </div>, document.body);
}
