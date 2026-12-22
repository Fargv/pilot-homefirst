import ActionButton from "./ui/Button.jsx";
import React, { useEffect, useState } from "react";
import { apiRequest } from "../api.js";

const endpoint = "/api/kitchen/household/preferences/menu";
const fields = [["likes","Dar prioridad a","Pasta, arroz"], ["avoid","No como estos ingredientes o platos","Cilantro, coliflor"],
  ["equipmentToAvoid","Evitar utensilios o aparatos mencionados en el título o los pasos","Horno, freidora de aire"]];

export default function MenuChoices({ manage }) {
  const [values,setValues] = useState(null);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [attempt,retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setMessage("");
    apiRequest(endpoint,{ signal:controller.signal }).then(setValues).catch(error => {
      if (!controller.signal.aborted) setMessage(error.message);
    });
    return () => controller.abort();
  },[attempt]);

  async function save(event,scope) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const payload = { scope, minutes:Number(form.get("minutes")) };
    for (const [field] of fields) payload[field] = String(form.get(field)).split(",").map(s => s.trim()).filter(Boolean);
    payload.diets = values[scope].diets || [];
    payload.allergens = scope === "personal" ? String(form.get("allergens") || "").split(",").map(s=>s.trim()).filter(Boolean) : values[scope].allergens || [];
    try {
      setBusy(true); setMessage("");
      const {choices} = await apiRequest(endpoint,{ method:"PUT", body:JSON.stringify(payload) });
      setValues(prev => ({ ...prev,[scope]:choices }));
      setMessage(scope === "home" ? "Preferencias del hogar guardadas." : "Tus preferencias se han guardado.");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <section className="settings-block lf-choices">
    <h3>Sugerencias del menú</h3>
    <p>Se aplican a las próximas propuestas. Los gustos personales cuentan cuando comes en casa. Las palabras se buscan en el texto disponible y no sirven para controlar alergias.</p>
    {values ? (manage ? ["personal","home"] : ["personal"]).map(scope =>
      <details key={scope}>
        <summary>{scope === "home" ? "Para todo el hogar" : "Para mí"}</summary>
        <form onSubmit={event => save(event,scope)}>
          {fields.map(([name,label,hint]) => <label key={name}>{label}
            <input name={name} defaultValue={values[scope][name]?.join(", ")} maxLength={300} placeholder={hint} />
          </label>)}
          {scope==="personal" && <label>Alérgenos que debo evitar
            <input maxLength={300} name="allergens" placeholder="Leche, huevo" defaultValue={values.personal.allergens?.join(", ")} />
            <small>Solo se propondrán platos verificados. El catálogo actual puede quedarse sin opciones. Revisa siempre ingredientes, etiquetas y trazas. No introduzcas diagnósticos.</small>
          </label>}
          <label>Tiempo preferido
            <select name="minutes" defaultValue={values[scope].minutes || 0}>
              <option value="0">Sin preferencia</option>
              {[15,30,45,60,90].map(n => <option value={n} key={n}>Hasta {n} min</option>)}
            </select>
          </label>
          <ActionButton keepLayout variant="primary" loading={busy} type="submit" className="kitchen-button" disabled={busy}>{busy ? "Guardando…" : "Guardar preferencias"}</ActionButton>
        </form>
      </details>) : message ? <button onClick={()=>retry(n=>n+1)}>Reintentar</button> : <p>Cargando preferencias…</p>}
    <div role="status">{message}</div>
  </section>;
}
