import React,{useEffect,useRef,useState} from "react";
import {parseReceipt,propose} from "../receiptParser.js";

export default function ReceiptReader({items,prefs,onReview,busy}) {
  const [url,setUrl]=useState("");
  const [message,setMessage]=useState("");
  const [crop,setCrop]=useState(0);
  const [angle,setAngle]=useState(0);
  const request=useRef(0);
  useEffect(()=>()=>{request.current++;if(url)URL.revokeObjectURL(url);},[url]);
  const [reading,setReading]=useState(false);
  async function scan(source,margin,rotation){
    const id=++request.current;
    setMessage("Leyendo en este dispositivo…");
    setReading(true);
    try {
      const {readReceipt}=await import("../receipt.js");
      const data=await readReceipt(source,margin,rotation);
      if(id!==request.current)return;
      const result=parseReceipt(data,prefs);
      onReview({...result,rows:propose(result.products,items,prefs.aliases)});
      setMessage(result.fromQR ? "Importe y fecha del QR. Revisa los productos." :
        result.amount ? "Revisa los céntimos, la fecha y las coincidencias antes de guardar." :
        "No se distingue el importe. Puedes escribirlo o ajustar la foto.");
    } catch {
      if(id===request.current){
        onReview({rows:[]});
        setMessage("No se pudo leer el ticket. Prueba con buena luz o completa la compra a mano.");
      }
    } finally { if(id===request.current)setReading(false); }
  }
  useEffect(()=>{
    if(url)void scan(url,0,0);
  },[url]);
  return <section className="lf-ticket">
    <strong>Leer ticket</strong>
    <small>La foto se procesa aquí y no se guarda. El QR de Hacienda puede aportar fecha e importe. Las abreviaturas y las sombras dificultan la lectura.</small>
    <input type="file" accept="image/*" aria-label="Fotografiar o elegir ticket" disabled={busy||reading} onChange={event=>{
      const file=event.target.files?.[0];
      if(!file)return;
      setCrop(0);setAngle(0);setUrl(URL.createObjectURL(file));event.target.value="";
    }}/>
    <span role="status">{message}</span>
    {url && <details><summary>Ver y ajustar foto</summary>
      <div className="lf-ticket-preview"><img src={url} alt="Ticket que estás revisando" style={{clipPath:"inset(0 "+crop+"%)",transform:"rotate("+angle+"deg)"}}/></div>
      <label>Recortar laterales <input type="range" min="0" max="35" value={crop} onChange={e=>setCrop(+e.target.value)}/></label>
      <label>Enderezar <input type="range" min="-15" max="15" step=".5" value={angle} onChange={e=>setAngle(+e.target.value)}/></label>
      <button type="button" className="kitchen-button secondary" disabled={busy||reading} onClick={()=>scan(url,crop/100,angle)}>Volver a leer</button>
    </details>}
  </section>;
}
