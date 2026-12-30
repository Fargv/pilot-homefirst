import GlassSurface from "../ui/GlassSurface.jsx";
import ActionButton from "../ui/Button.jsx";
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Flame,Clock,ChevronUp,X} from "lucide-react";
import {useCookingSession} from "../../contexts/CookingSessionContext.jsx";
import {useDialogFocus} from "../../hooks/useDialogFocus.js";
import {formatRemaining,getNextActiveTimer,getRemainingMs,normalizeTimerStatus} from "../../utils/timerService.js";

const corners=["bottom-right","bottom-left","top-right","top-left"];
const cornerKey="lunchfy:cooking-corner";
function readCorner(){try{const saved=localStorage.getItem(cornerKey);return corners.includes(saved)?saved:corners[0];}catch{return corners[0];}}
const primarySelector=".kitchen-ui-bottom-nav,.kitchen-ui-fab,.dishes-fab,.kitchen-week-header,.kitchen-weekday-tabs,.dc2-empty-cta,.dc2-btn,.kitchen-fab";
function topOffset(){
  const controls=[...document.querySelectorAll(".kitchen-week-header,.kitchen-weekday-tabs")].filter(el=>el.getClientRects().length);
  return Math.min(innerHeight*.34,Math.max(84,...controls.map(el=>el.getBoundingClientRect().bottom+10)));
}
function overlaps(a,b){return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;}
export default function CookingSessionBanner(){
  const {session,isStepperOpen,openStepper,timerTick,endSession,closedSession,closeWithUndo,undoClose}=useCookingSession();
  void timerTick;
  const [corner,setCorner]=useState(readCorner);
  const [delta,setDelta]=useState(null);
  const [top,setTop]=useState(84);
  const [confirm,setConfirm]=useState(false);
  const ref=useRef(null), drag=useRef(null), suppress=useRef(false);
  const dialogRef=useDialogFocus(confirm,()=>setConfirm(false));
  const visible=Boolean(session)&&!isStepperOpen;
  useEffect(()=>{document.body.classList.toggle("has-cooking-banner",visible);return()=>document.body.classList.remove("has-cooking-banner");},[visible]);
  useLayoutEffect(()=>{
    if(!visible)return;
    const update=()=>setTop(topOffset());
    update(); window.addEventListener("resize",update); window.addEventListener("scroll",update,true);
    return()=>{window.removeEventListener("resize",update);window.removeEventListener("scroll",update,true);};
  },[visible,corner]);
  if(!visible) return closedSession&&!session?createPortal(<div className="rc-undo" role="status">Cocina cerrada <button onClick={undoClose}>Deshacer</button></div>,document.body):null;
  const current=session.steps[session.currentStepIndex];
  const next=getNextActiveTimer(session.timers);
  const hasRunning=Object.values(session.timers||{}).some(t=>normalizeTimerStatus(t.status)==="running");
  const saveCorner=point=>{setCorner(point);try{localStorage.setItem(cornerKey,point);}catch{}};
  function start(e){
    if(e.button!==0||e.target.closest(".rc-banner-close,.rc-banner-expand"))return;
    drag.current={x:e.clientX,y:e.clientY,rect:ref.current.getBoundingClientRect()};
    e.currentTarget.setPointerCapture(e.pointerId);
    suppress.current=false;
  }
  function move(e){if(!drag.current)return;const x=e.clientX-drag.current.x,y=e.clientY-drag.current.y;if(Math.hypot(x,y)>6){suppress.current=true;}if(suppress.current)setDelta({x,y});}
  function finish(e){
    const d=drag.current;if(!d)return;drag.current=null;setDelta(null);
    if(!suppress.current)return;
    const rect=d.rect,w=rect.width,h=rect.height;
    const cx=rect.left+w/2+e.clientX-d.x,cy=rect.top+h/2+e.clientY-d.y;
    const buttons=[...document.querySelectorAll(primarySelector)].filter(el=>el.getClientRects().length&&!ref.current.contains(el)).map(el=>el.getBoundingClientRect());
    const candidates=corners.map(c=>{const left=c.endsWith("left")?16:innerWidth-w-16,top=c.startsWith("top")?topOffset():innerHeight-h-(innerWidth<768?86:20);return {c,dist:Math.hypot(left+w/2-cx,top+h/2-cy),blocked:buttons.some(b=>overlaps({left,top,right:left+w,bottom:top+h},b))};}).sort((a,b)=>Number(a.blocked)-Number(b.blocked)||a.dist-b.dist);
    saveCorner(candidates[0].c);
  }
  const reopen=()=>{if(suppress.current){suppress.current=false;return;}openStepper();};
  return createPortal(<>
    <GlassSurface ref={ref} className={`cm-banner rc-banner glass-pill ${corner}`} style={{"--rc-banner-top":`${top}px`,...(delta?{transform:`translate(${delta.x}px,${delta.y}px)`,transition:"none"}:{})}} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={()=>{drag.current=null;setDelta(null);}} onClick={e=>{if(!e.target.closest("button"))reopen();}} >
      <div className="cm-banner-flame"><Flame size={23}/></div>
      <button className="rc-banner-content" onClick={reopen} aria-label="Reabrir modo cocina"><strong>{session.recipeName}</strong><small>Paso {session.currentStepIndex+1} de {session.steps.length}{current?.title?` · ${current.title}`:""}</small>{next&&<span className="rc-state"><Clock size={14}/>{normalizeTimerStatus(next.status)==="finished"?"Terminado":`Próximo: ${next.timerLabel} · ${formatRemaining(getRemainingMs(next))}`}</span>}</button>
      <div className="rc-banner-actions"><button className="rc-icon rc-banner-expand" aria-label="Abrir receta" onClick={openStepper}><ChevronUp/></button><button className="rc-icon rc-banner-close" aria-label="Cerrar cocina" onClick={()=>hasRunning?setConfirm(true):closeWithUndo()}><X/></button></div>
    </GlassSurface>
    {confirm&&<div className="kitchen-modal-backdrop rc-shade rc-confirm" onClick={()=>setConfirm(false)}><section ref={dialogRef} role="alertdialog" aria-modal="true" aria-label="¿Cerrar la cocina?" className="rc-dialog rc-confirm-card" onClick={e=>e.stopPropagation()}><header className="rc-header"><h2>¿Cerrar la cocina?</h2></header><div className="rc-scroll">Hay temporizadores en marcha. Si cierras la receta, se detendrán y perderás el progreso.</div><footer className="rc-footer"><button className="rc-secondary" onClick={()=>setConfirm(false)}>Seguir cocinando</button><ActionButton keepLayout variant="primary" type="submit" className="rc-primary" onClick={()=>{setConfirm(false);endSession();}}>Cerrar receta</ActionButton></footer></section></div>}
  </>,document.body);
}
