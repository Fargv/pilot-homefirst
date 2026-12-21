import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Ellipsis, Shuffle, BookOpen, RotateCw, Pencil } from "lucide-react";
import MobileHeader from "./MobileHeader.jsx";

export const weekdays = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];
const dateFormat = new Intl.DateTimeFormat("es", {day:"numeric",month:"short"});
export function MobileWeekHeader({start,end,label,step,today,meal,switchMeal,showMeals,days,selected,select,suggest,disabled,menu}) {
  const title = dateFormat.formatRange(new Date(start+"T12:00"),new Date(end+"T12:00"));
  return <MobileHeader title={title} label={label} action={<div className="mh-row">
    <button aria-label="Semana anterior" onClick={()=>step(-1)}><ChevronLeft size={17}/></button>
    <button aria-label="Semana siguiente" onClick={()=>step(1)}><ChevronRight size={17}/></button>
    <details><summary aria-label="Más opciones"><Ellipsis size={18}/></summary><div className="mh-menu">{menu}</div></details>
  </div>}>
    <div className="mh-row">{showMeals && <div className="mh-segment">{["lunch","dinner"].map((key,i)=><button key={key} aria-pressed={meal===key} onClick={()=>switchMeal(key)}>{i?"Cenas":"Comidas"}</button>)}</div>}
      {today && <button onClick={today}>Volver a hoy</button>}
      <button onClick={suggest} disabled={disabled}>Sugerir</button></div>
    <div className="mh-days">{weekdays.map((name,i)=><button key={name} aria-label={name} aria-pressed={selected===i} onClick={()=>select(i)}>{name.slice(0,2)}<i data-planned={Boolean(days[i]?.mainDishId||days[i]?.isLeftovers)}/></button>)}</div>
  </MobileHeader>;
}

export function MobileDayCard({dayKey,register,title,name,image,ingredients,planned,dinner,flipped,flip,recipe,edit,random,menu,notice,error}) {
  const [failed,setFailed]=useState("");
  const heading=<header>{title}{notice && <small> · {notice}</small>}</header>;
  return <article id={"daycard-"+dayKey} ref={register} tabIndex={-1} className={"mc-card"+(planned?"":" is-empty")+(dinner?" is-dinner":"")}>
    <div className={"mc-inner"+(flipped?" is-back":"")}>
      <section className="mc-face" inert={flipped?"":undefined} aria-hidden={flipped}>{heading}
        <div className="mc-body">{planned && <div className="mc-photo">{image && image!==failed?<img src={image} alt="" onError={()=>setFailed(image)}/>:name?.[0]}</div>}<h3>{planned?name:"Sin planificar"}</h3>{error && <small role="alert">{error}</small>}
          {planned && <button className="mc-link" onClick={flip}><RotateCw size={14}/> Ingredientes</button>}</div>
        <div className="mc-actions">{planned && <button onClick={recipe}><BookOpen size={15}/>Receta</button>}{edit && <button onClick={edit}><Pencil size={14}/>{planned?"Editar":"Añadir plato"}</button>}{random && <button onClick={random}><Shuffle size={14}/>Al azar</button>}{menu && <button aria-label="Más acciones" onClick={menu}><Ellipsis size={16}/></button>}</div>
      </section>
      <section className="mc-face mc-back" inert={!flipped?"":undefined} aria-hidden={!flipped}>{heading}<div className="mc-body"><h3>Ingredientes</h3>{ingredients?.length?ingredients.map((x,i)=><span key={i}>{x.displayName||x.name||x.canonicalName}</span>):"Sin ingredientes guardados"}</div><div className="mc-actions"><button onClick={flip}>Volver al plato</button></div></section>
    </div>
  </article>;
}
