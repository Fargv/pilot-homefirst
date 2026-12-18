import React, { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { alternatives, recipeTime } from "../utils/alternatives.js";

export default function DishAlternatives({ week, day, mealType, dishes, close, choose }) {
  const [mode, setMode] = useState("taste");
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState(null);
  const [error, setError] = useState("");
  const ref = useDialogFocus(true, close);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/api/kitchen/weeks/${week}/day/${day.date.slice(0,10)}/random-main`, {
      method: "POST", signal: controller.signal,
      body: JSON.stringify({ mealType, alternatives: true })
    }).then(data => {
      if (!controller.signal.aborted) setIds(data.ids || []);
    }).catch(() => {
      if (!controller.signal.aborted) setError("No se pudieron cargar alternativas. Cierra y vuelve a intentarlo.");
    });
    return () => controller.abort();
  }, [week, day.date, mealType]);
  const options = alternatives(ids || [], dishes, mode, query);
  return (
    <div className="kitchen-modal-backdrop" onClick={close}>
      <section ref={ref} className="kitchen-modal lf-options" role="dialog" aria-modal="true"
        aria-label="Cambiar plato" onClick={event => event.stopPropagation()}>
        <h3>¿Qué te apetece cambiar?</h3>
        <p className="kitchen-muted">Sustituye {dishes.get(day.mainDishId)?.name || "el plato"} solo para este día.</p>
        <div className="lf-reasons">
          {[["taste","Otra idea"],["time","Menos tiempo"],["ingredient","Sin un ingrediente"]].map(([key,label]) =>
            <button type="button" key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>)}
        </div>
        {mode === "ingredient" && <>
          <input className="kitchen-input" aria-label="Ingrediente que prefieres evitar" placeholder="Ej. cebolla"
            value={query} onChange={event => setQuery(event.target.value)} />
          <small>Solo buscamos en los textos guardados. Este filtro no comprueba alérgenos.</small>
        </>}
        {mode === "time" && <small>Primero los más rápidos con tiempo de preparación y cocción registrado.</small>}
        <div role="status">{error || (ids === null ? "Buscando platos…" : !options.length ? "No hay alternativas con estos criterios." : "")}</div>
        {options.slice(0,5).map(dish => (
          <button key={dish._id} type="button" className="lf-option" onClick={() => choose(dish)}>
            <strong>{dish.name}</strong>{recipeTime(dish) && <span>{recipeTime(dish)} min</span>}
          </button>
        ))}
        <button type="button" className="kitchen-button secondary" onClick={close}>Mantener plato</button>
      </section>
    </div>
  );
}
