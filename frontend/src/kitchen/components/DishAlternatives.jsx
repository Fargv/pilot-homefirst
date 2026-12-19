import React, { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { alternatives, alternativePools, recipeTime } from "../utils/alternatives.js";
import ExpandableSearch from "./ui/ExpandableSearch.jsx";
import { Dices } from "lucide-react";

export default function DishAlternatives({ week, day, mealType, dishes, close, choose, create, random }) {
  const [mode, setMode] = useState("taste");
  const [route, setRoute] = useState("suggested");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const ref = useDialogFocus(true, close);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/api/kitchen/weeks/${week}/day/${day.date.slice(0,10)}/random-main`, {
      method: "POST", signal: controller.signal,
      body: JSON.stringify({ mealType, alternatives: true, suggestionSeed: `${Date.now()}-${refresh}` })
    }).then(data => {
      if (!controller.signal.aborted) { setIds(data.ids || []); setError(""); }
    }).catch(() => {
      if (!controller.signal.aborted) setError("No se pudieron cargar alternativas. Cierra y vuelve a intentarlo.");
    });
    return () => controller.abort();
  }, [week, day.date, mealType, refresh]);
  const options = alternatives(ids || [], dishes, mode, query);
  const { own: ownMatches } = alternativePools(dishes, day.mainDishId, mealType, search);
  return (
    <div className="kitchen-modal-backdrop" onClick={close}>
      <section ref={ref} className="kitchen-modal lf-options" role="dialog" aria-modal="true"
        aria-label="Cambiar plato" onClick={event => event.stopPropagation()}>
        <h3>Cambiar plato</h3>
        <p className="kitchen-muted">{day.mainDishId ? `Sustituye ${dishes.get(day.mainDishId)?.name || "el plato"} solo para este día.` : "Elige un plato para este día."}</p>
        <div className="lf-alternative-routes" role="group" aria-label="Cómo elegir el plato">
          {[["suggested","Sugerencias para ti"],["own","Escribir o buscar un plato"]].map(([key,label]) => <button type="button" className={`phdr-seg${route === key ? " is-active" : ""}`} aria-pressed={route === key} key={key} onClick={() => setRoute(key)}>{label}</button>)}
        </div>
        {random && <button type="button" className="lf-alternative-random" onClick={random}><Dices size={16} aria-hidden="true" /> Al azar</button>}
        {route === "suggested" && <>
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
            <strong>{dish.name}</strong><span>{recipeTime(dish) ? `${recipeTime(dish)} min · ` : ""}Para variar el menú</span>
          </button>
        ))}
        <button type="button" className="kitchen-button secondary" disabled={ids === null} onClick={() => { setIds(null); setRefresh(value => value + 1); }}>Ver otros</button>
        </>}
        {route === "own" && <>
          <ExpandableSearch value={search} onChange={setSearch} label="Buscar un plato" />
          <div className="lf-alternative-list">{ownMatches.map(dish => <button key={dish._id} type="button" className="lf-option" onClick={() => choose(dish)}><strong>{dish.name}</strong>{recipeTime(dish) && <span>{recipeTime(dish)} min</span>}</button>)}{!ownMatches.length && <p className="kitchen-muted">No hay platos que coincidan.</p>}</div>
          {create && search.trim() && !ownMatches.length && <button type="button" className="kitchen-button secondary" onClick={() => create(search.trim())}>Crear «{search.trim()}»</button>}
        </>}
        <button type="button" className="kitchen-button secondary" onClick={close}>Cancelar</button>
      </section>
    </div>
  );
}
