import ActionButton from "./ui/Button.jsx";
import React,{useEffect,useRef,useState} from "react";

import { Camera, Check, ImagePlus } from "lucide-react";
import { preferredReceiptMethod, resetReceiptLearning } from "../receiptLearning.js";
import TicketCamera from "./TicketCamera.jsx";
import "./ticket.css";

export default function ReceiptReader({prefs,onReview,busy,onReading,storeName,total,onEvidence}) {
  const fileInput=useRef(null);
  const [camera,setCamera]=useState(false);
  const [success,setSuccess]=useState(false);
  const [progress,setProgress]=useState();
  function acceptPhoto(file){
    setCamera(false);
    if(!file)return;
    setCrop(0);setAngle(0);setUrl(URL.createObjectURL(file));
  }
  function choose(){
    setCamera(false);
    fileInput.current.click();
  }
  const [url,setUrl]=useState("");
  const [message,setMessage]=useState("");
  const [crop,setCrop]=useState(0);
  const [angle,setAngle]=useState(0);
  const request=useRef(0);
  const activeScan=useRef(null);
  useEffect(()=>()=>{request.current++;activeScan.current?.abort();if(url)URL.revokeObjectURL(url);},[url]);
  const [reading,setReading]=useState(false);
  async function scan(source,margin,rotation){
    const id=++request.current;
    activeScan.current?.abort();
    const controller=new AbortController();
    activeScan.current=controller;
    setSuccess(false);
    onEvidence([]);
    setProgress(undefined);
    setMessage("Preparando la foto…");
    setReading(true);
    onReading(true);
    try {
      const {readReceipt}=await import("../receipt.js");
      const result=await readReceipt(source,margin,rotation,prefs,(label,value)=>{
        if(id===request.current){setMessage(label);setProgress(value);}
      }, evidence=>{if(id===request.current)onEvidence(evidence);}, preferredReceiptMethod, controller.signal);
      if(id!==request.current)return;
      onReview(result);
      setSuccess(Boolean(result.store && result.amount));
      setMessage(!result.amount ? "No se distingue el total. Escríbelo o ajusta la foto." :
        !result.store ? "Selecciona el supermercado y comprueba el total." :
        "Comprueba el supermercado y el total antes de guardar.");
    } catch {
      if(id===request.current){
        onReview({store:"",amount:""});
        setMessage("No se pudo leer el ticket. Prueba con buena luz o completa la compra a mano.");
      }
    } finally { if(id===request.current){setReading(false);onReading(false);} }
  }
  useEffect(()=>{
    if(url)void scan(url,0,0);
  },[url]);
  return <section className="lf-ticket">
    <input hidden ref={fileInput} type="file" accept="image/*" aria-label="Elegir foto del ticket" disabled={busy||reading} onChange={event=>{
      acceptPhoto(event.target.files?.[0]);event.target.value="";
    }}/>
    {camera && <TicketCamera onClose={()=>setCamera(false)} onPhoto={acceptPhoto} onChoose={choose}/>}
    <div role="status" className={success ? "ticket-result" : "ticket-status"}>
      {success && <span className="ticket-check" aria-hidden="true"><Check size={20}/></span>}
      {message && <div>{success && <strong>Ticket leído</strong>}<span>{message}</span>
        {success && storeName && total && <b>{storeName} · {Number(total).toLocaleString("es-ES",{style:"currency",currency:"EUR"})}</b>}
      </div>}
    </div>
    {reading ? <progress max="1" value={progress} aria-label="Lectura del ticket"/> :
      <div className={success ? "ticket-actions reviewed" : "ticket-actions"}>
        <button type="button" className="ticket-snap" onClick={()=>navigator.mediaDevices?.getUserMedia ? setCamera(true) : choose()} disabled={busy}>
          <Camera size={21}/>{url ? "Repetir foto" : "Hacer foto del ticket"}
        </button>
        <button type="button" className="ticket-upload" onClick={choose} disabled={busy}>
          <ImagePlus size={20}/>{url ? "Cambiar foto" : "Subir foto del ticket"}
        </button>
      </div>}
    {!url && <small>Incluye el nombre del supermercado y el total.</small>}
    <small>Por privacidad, la foto se lee solo en tu dispositivo: no se envía ni se guarda y se descarta al cerrar. Solo guardamos el supermercado y el total que confirmes. El lector mejora con tus confirmaciones en este dispositivo. <button type="button" className="ticket-reset-learning" disabled={busy||reading} onClick={()=>{resetReceiptLearning();onEvidence([]);setMessage("Aprendizaje local borrado.");setSuccess(false);}}>Borrar aprendizaje del lector</button></small>
    {url && !reading && <details><summary>Ver y ajustar foto</summary>
      <div className="lf-ticket-preview"><img src={url} alt="Ticket que estás revisando" style={{clipPath:"inset(0 "+crop+"%)",transform:"rotate("+angle+"deg)"}}/></div>
      <label>Recortar laterales <input type="range" min="0" max="35" value={crop} onChange={e=>setCrop(+e.target.value)}/></label>
      <label>Enderezar <input type="range" min="-15" max="15" step=".5" value={angle} onChange={e=>setAngle(+e.target.value)}/></label>
      <ActionButton keepLayout variant="secondary" type="button" className="kitchen-button secondary" disabled={busy||reading} onClick={()=>scan(url,crop/100,angle)}>Volver a leer</ActionButton>
    </details>}
  </section>;
}
