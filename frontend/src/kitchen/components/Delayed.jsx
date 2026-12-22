import React,{useEffect,useState} from "react";

export default function Delayed({children,ms=300}) {
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    const id=setTimeout(()=>setReady(true),ms);
    return ()=>clearTimeout(id);
  },[ms]);
  return ready ? <div className="lf-handoff">{children}</div> : <span role="status" aria-label="Cargando"/>;
}
