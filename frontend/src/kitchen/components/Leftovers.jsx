import React, { useEffect, useState } from "react";
import { Check, Snowflake } from "lucide-react";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { apiRequest } from "../api.js";

export function ContainerIcon({size=18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <rect x="2" y="6" width="20" height="4" rx="1.6"/>
    <path d="M4 10l1 8q.2 1.5 2 1.5h10q1.8 0 2-1.5l1-8M9 10v2h6v-2M9 6V4h6v2"/>
  </svg>;
}
export function snapshot(day) {
  const legacy = day.leftoversSourceDishId && day.leftoversSourceDate ? [{
    date:day.leftoversSourceDate.slice(0,10), mealType:day.leftoversSourceMealType || "lunch",
    mainDishId:day.leftoversSourceDishId, dishName:day.leftoversSourceDishName || "Plato"
  }] : [];
  return {isLeftovers:true, leftoverSources:day.leftoverSources?.length ? day.leftoverSources : legacy,
    leftoverText:day.leftoverText ?? (!legacy.length && !day.leftoverSources?.length && day.isLeftovers ? "Sobras" : ""),
    leftoverPortion:day.leftoverPortion || null};
}
const portions = {1:"Para 1",2:"Para 2",all:"Para todos"};
const key = item => [item.date,item.mealType,item.mainDishId].join("/");
const label = date => new Date(date+"T12:00:00").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"short"});
function description(sources,text) {
  const names = sources.map(item=>item.dishName);
  return [names.length ? "Sobras de "+new Intl.ListFormat("es").format(names) : "",text].filter(Boolean).join(" · ");
}

export function LeftoverBody({day,change,remove,busy}) {
  const {leftoverSources,leftoverText,leftoverPortion} = snapshot(day);
  return <>
    <div className="lf-saved">
      <span className="lf-box"><ContainerIcon size={34}/></span>
      <strong>{description(leftoverSources,leftoverText)}</strong>
      {leftoverPortion && <span>{portions[leftoverPortion]}</span>}
    </div>
    {change && <div className="dc2-actions">
      <button className="dc2-btn dc2-btn-recipe" disabled={busy} onClick={change}>Cambiar</button>
      <button className="dc2-btn dc2-btn-edit" disabled={busy} onClick={remove}>Quitar sobras</button>
    </div>}
  </>;
}

export default function Leftovers({day,week,close,save}) {
  const initial = snapshot(day);
  const [selected,setSelected] = useState(initial.leftoverSources);
  const [text,setText] = useState(initial.leftoverText);
  const [portion,setPortion] = useState(initial.leftoverPortion);
  const [items,setItems] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const date = day.date.slice(0,10);
  const cancel = () => { if (!busy) close(); };
  const ref = useDialogFocus(true,cancel);
  useEffect(()=>{
    const controller = new AbortController();
    const saved = snapshot(day).leftoverSources;
    apiRequest(`/api/kitchen/weeks/${week}/day/${date}/leftovers?mealType=dinner`,{signal:controller.signal})
      .then(({leftovers})=>{
        if (controller.signal.aborted) return;
        const choices = new Map(leftovers.map(item=>[key(item),item]));
        saved.forEach(item=>choices.set(key(item),item));
        const latest = leftovers.find(item=>item.mealType==="lunch") || leftovers[0];
        if (!day.isLeftovers && latest) setSelected([latest]);
        const list = [...choices.values()];
        if (latest) list.unshift(...list.splice(list.findIndex(item=>key(item)===key(latest)),1));
        setItems(list);
      }).catch(()=>{
        if (!controller.signal.aborted) {
          setItems(saved);
          setError("No se pudieron cargar los últimos platos. Puedes escribir las sobras.");
        }
      });
    return ()=>controller.abort();
  },[week,date,day]);
  const preview = description(selected,text);
  function row(item) {
    const checked = selected.some(s=>key(s)===key(item));
    const age = (Date.parse(date)-Date.parse(item.date))/86400000;
    return <button key={key(item)} className="lf-source" aria-pressed={checked} onClick={()=>setSelected(checked ?
      selected.filter(s=>key(s)!==key(item)) : [...selected,item])}>
      <span><strong>{item.dishName}</strong><small>{label(item.date)} · {item.mealType==="lunch"?"Comida":"Cena"}</small>
        {checked && age>3 && <small className="lf-age"><Snowflake size={14}/>Lleva {age} días en la nevera</small>}</span>
      <span className="lf-tick">{checked && <Check size={15}/>}</span>
    </button>;
  }
  async function submit() {
    setBusy(true);
    const result = await save({isLeftovers:true,leftoverSources:selected,leftoverText:text,leftoverPortion:portion});
    if (result) close();
    else { setBusy(false); setError("No se pudo guardar la cena. Vuelve a intentarlo."); }
  }
  return <div className="kitchen-modal-backdrop plan-shade" onClick={cancel}>
    <section className="plan-dialog lf-sheet" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Cenar sobras" ref={ref} onClick={e=>e.stopPropagation()}>
      <header><span className="lf-box"><ContainerIcon size={24}/></span><div><h3>Cenar sobras</h3><small>{label(date)} · Cena</small></div></header>
      {items===null ? <small>Cargando platos…</small> : <>
        {items.length>0 && <div><h4>{items[0].date===date?"Sobras de hoy":"Sobras recientes"}</h4>{row(items[0])}</div>}
        {items.length>1 && <div><h4>De tus últimos platos</h4><div className="lf-history-list">{items.slice(1).map(row)}</div></div>}
        <div><label htmlFor="lf-note">Otra cosa: escribe lo que sea</label>
        <textarea id="lf-note" rows="2" placeholder="Ej. Lo que quedó de la pizza" value={text} onChange={e=>setText(e.target.value)}/></div>
        <div><h4>Cantidad <span>· Opcional</span></h4><div className="lf-portion">{Object.entries(portions).map(([id,name])=>
          <button key={id} aria-pressed={portion===id} onClick={()=>setPortion(portion===id?null:id)}>{name}</button>)}</div></div>
        {preview && <div className="lf-preview" aria-live="polite"><small>Vista previa</small><strong>{preview}</strong></div>}
      </>}
      {error && <small role="alert">{error}</small>}
      <footer><button disabled={busy} onClick={cancel}>Cancelar</button><button className="chosen" disabled={!preview || busy || !items} onClick={submit}>Guardar sobras</button></footer>
    </section>
  </div>;
}
