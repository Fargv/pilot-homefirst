import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";

export function useCookingAlarms(session, scope) {
  const [message,setMessage] = useState("");
  const times = JSON.stringify(Object.values(session?.timers || {}).filter(t=>t.status==="running")
    .map(t=>Date.parse(t.startedAt) + t.durationMs - t.elapsed).sort((a,b)=>a-b));
  useEffect(()=>{
    let current=true;
    async function sync() {
      const key = "lf-alarm/" + scope;
      try {
        const previous = JSON.parse(localStorage.getItem(key) || "null");
        if (times==="[]" && (!previous || previous.cleared)) return;
        if (typeof Notification === "undefined" || Notification.permission !== "granted") {
          if (current) setMessage("Aviso en la app. Activa las notificaciones en Ajustes para recibir avisos en segundo plano.");
          if (!previous) return;
        }
        const record = {device:previous?.device || crypto.randomUUID(), revision:Math.max(Date.now(), (previous?.revision || 0)+1)};
        localStorage.setItem(key,JSON.stringify(record));
        const result = await apiRequest("/api/kitchen/push/timers", {
          method:"PUT", body:JSON.stringify({...record,scope,deadlines:JSON.parse(times)})
        });
        if (times==="[]" && JSON.parse(localStorage.getItem(key) || "null")?.revision === record.revision)
          localStorage.setItem(key,JSON.stringify({...record,cleared:true}));
        if (current) setMessage(result.enabled ? "Aviso programado. La entrega depende de la conexión." : "Aviso solo en la app. Revisa las notificaciones en Ajustes.");
      } catch {
        if (current) setMessage("No se pudo sincronizar el aviso. Mantén abierta la receta.");
      }
    }
    void sync();
    window.addEventListener("online",sync);
    return ()=>{current=false;window.removeEventListener("online",sync);};
  },[times,scope]);
  return times==="[]" ? "" : message;
}
