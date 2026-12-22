import ActionButton from "./ui/Button.jsx";
import { ContainerIcon } from "./Leftovers.jsx";
import React, { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { alternatives, alternativePools, recipeTime } from "../utils/alternatives.js";
import ExpandableSearch from "./ui/ExpandableSearch.jsx";
import { Dices, Sparkles, Search, RefreshCw } from "lucide-react";

export default function DishAlternatives({ week, day, mealType, dishes, close, choose, create, random, leftovers }) {
  const [mode, setMode] = useState("taste");
  const [route, setRoute] = useState("suggested");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState(null);
  const [previous, setPrevious] = useState([]);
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
  if (mode === "taste") options.sort((a,b) => Number(previous.includes(a._id)) - Number(previous.includes(b._id)));
  const title = day.mainDishId || day.isLeftovers ? "Cambiar plato" : "Sugerencias para ti";
  const date = new Date(day.date.slice(0,10)+"T12:00:00").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long"});
  function row(dish, index) {
    const time = recipeTime(dish);
    const ingredients = dish.ingredients?.length ? dish.ingredients : dish.recipe?.ingredients || [];
    const first = ingredients[0]?.displayName || ingredients[0]?.name;
    const steps = Array.isArray(dish.recipe?.steps) ? dish.recipe.steps.length : 0;
    const reasons = [
      time && time <= 20 && "Listo en poco tiempo",
      first && "Con " + first.toLocaleLowerCase("es"),
      ingredients.length && ingredients.length <= 5 && "Solo " + ingredients.length + (ingredients.length === 1 ? " ingrediente" : " ingredientes"),
      steps && steps <= 4 && (steps === 1 ? "En un solo paso" : "En "+steps+" pasos"),
      dish.dishCategoryId?.name && "Otra idea de "+dish.dishCategoryId.name.toLocaleLowerCase("es")
    ].filter(Boolean);
    const photo = [dish.photoUrl,dish.imageUrl,dish.photo,dish.image,dish.recipe?.imageUrl].find(v=>typeof v==="string" && v.trim());
    return <button key={dish._id} type="button" className="plan-row" onClick={()=>choose(dish)}>
      <span className="plan-thumb" aria-hidden="true">{/pollo|ave/i.test(dish.name) ? "🍗" : /crema|sopa|lentejas/i.test(dish.name) ? "🥣" : /pescado|merluza|atún/i.test(dish.name) ? "🐟" : /verdura|ensalada/i.test(dish.name) ? "🥗" : "🍽️"}{photo && <img src={photo} alt="" onError={e=>e.currentTarget.remove()} />}</span>
      <span><strong>{dish.name}</strong>{route==="suggested" && <small>{reasons[index % reasons.length] || "Sin repetir plato esta semana"}</small>}</span>
      <small>{time ? time+" min" : "Sin tiempo indicado"}</small>
    </button>;
  }
  const { own: ownMatches } = alternativePools(dishes, day.mainDishId, mealType, search);
  return (
    <div className="kitchen-modal-backdrop plan-shade" onClick={close}>
      <section ref={ref} className="plan-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}>
        <header><h3>{title}</h3><small>{date} · {mealType==="dinner" ? "Cena" : "Comida"}</small></header>
        <div className="plan-routes" role="group" aria-label="Cómo elegir el plato">
          {[["suggested","Sugerencias para ti",Sparkles],["own","Escribir o buscar un plato",Search]].map(([key,label,Icon]) =>
            <button type="button" aria-pressed={route===key} key={key} onClick={()=>setRoute(key)}><Icon size={18}/>{label}</button>)}
          {leftovers && <button type="button" onClick={leftovers}><ContainerIcon/>Cenar sobras</button>}
          {random && <button type="button" onClick={random}><Dices size={18}/>Al azar</button>}
        </div>
        <div className="plan-results">
        {route === "suggested" && <>
        <div className="plan-filters">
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
        {options.slice(0,5).map(row)}
        <button type="button" className="plan-refresh" disabled={!error && ids === null} onClick={() => { setPrevious(options.slice(0,5).map(d=>d._id)); setIds(null); setRefresh(value => value + 1); }}><RefreshCw size={15}/>Ver otros</button>
        </>}
        {route === "own" && <>
          <ExpandableSearch value={search} onChange={setSearch} label="Buscar un plato" />
          <div className="lf-alternative-list">{ownMatches.map(row)}{!ownMatches.length && <p className="kitchen-muted">No hay platos que coincidan.</p>}</div>
          {create && search.trim() && !ownMatches.length && <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" onClick={() => create(search.trim())}>Crear «{search.trim()}»</ActionButton>}
        </>}
        </div><footer><button type="button" onClick={close}>Cancelar</button></footer>
      </section>
    </div>
  );
}
