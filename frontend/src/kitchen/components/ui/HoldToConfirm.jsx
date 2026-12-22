import React, { useLayoutEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { createHoldConfirmation, HOLD_CONFIRM_MS } from "./holdConfirmation.js";

export default function HoldToConfirm({ onConfirm, onAccessibleConfirm, disabled=false, busy=false, label, description }) {
  const [holding,setHolding]=useState(false);
  const callback=useRef(onConfirm);
  const hold=useRef(null);
  const input=useRef(null);
  useLayoutEffect(()=>{callback.current=onConfirm;},[onConfirm]);
  useLayoutEffect(()=>{
    const controller=createHoldConfirmation({confirm:()=>callback.current(),change:setHolding});
    hold.current=controller;
    const cancel=()=>{controller.release();input.current=null;};
    const hide=()=>{if(document.hidden)cancel();};
    window.addEventListener("blur",cancel);
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      window.removeEventListener("blur",cancel);
      document.removeEventListener("visibilitychange",hide);
      cancel();hold.current=null;
    };
  },[]);
  useLayoutEffect(()=>{
    if(disabled || busy){hold.current?.release();input.current=null;}
  },[disabled,busy]);
  function release(){
    const completed=hold.current?.release();
    input.current=null;
    return completed;
  }
  return <button type="button" className={`lf-hold-confirm${holding?" is-holding":""}`}
    disabled={disabled||busy} aria-busy={busy} aria-label={label}
    aria-describedby={description} style={{"--hold-time":HOLD_CONFIRM_MS+"ms"}}
    onPointerDown={event=>{
      if(!event.isPrimary||event.button!==0||input.current!==null)return;
      input.current=event.pointerId;event.currentTarget.setPointerCapture?.(event.pointerId);
      hold.current?.start();
    }}
    onPointerMove={event=>{
      if(input.current!==event.pointerId)return;
      const rect=event.currentTarget.getBoundingClientRect();
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)release();
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onBlur={release}
    onContextMenu={event=>event.preventDefault()}
    onKeyDown={event=>{
      if(event.key!==" " && event.key!=="Enter")return;
      event.preventDefault();
      if(event.repeat||input.current!==null)return;
      input.current="keyboard";hold.current?.start();
    }}
    onKeyUp={event=>{
      if(event.key!==" " && event.key!=="Enter")return;
      event.preventDefault();
      if(input.current==="keyboard" && !release())onAccessibleConfirm?.();
    }}
    onClick={event=>{if(event.detail===0 && input.current===null && !hold.current?.completed)onAccessibleConfirm?.();}}>
    <span className="lf-hold-fill" aria-hidden="true"/>
    <span className="lf-hold-label"><Trash2 size={16} aria-hidden="true"/>{busy?"Borrando…":holding?"Mantén pulsado…":"Borrar semana"}</span>
  </button>;
}
