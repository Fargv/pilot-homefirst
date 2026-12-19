import React, { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";

function stop(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

export default function TicketCamera({ onClose, onPhoto, onChoose }) {
  const dialog = useRef(null);
  const video = useRef(null);
  const guide = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [taking, setTaking] = useState(false);
  useEffect(() => {
    const modal = dialog.current;
    const player = video.current;
    modal.showModal();
    let closed = false;
    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1920 } }
        });
        if (closed) return stop(stream);
        player.srcObject = stream;
        await player.play();
      } catch (e) {
        if (closed) return;
        stop(player.srcObject);
        setError(e.name === "NotAllowedError"
          ? "La cámara no tiene permiso. Actívalo en tu navegador o elige una foto."
          : "No se puede abrir la cámara. Puedes elegir una foto del ticket.");
      }
    }
    void start();
    function hide() { if (document.hidden) modal.close(); }
    document.addEventListener("visibilitychange", hide);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", hide);
      stop(player.srcObject);
      player.srcObject = null;
      modal.close();
    };
  }, []);

  function capture() {
    const player = video.current;
    if (!player.videoWidth || taking) return;
    setTaking(true);
    // Map the visible guide back through object-fit: cover, retaining a small margin.
    const rect = player.getBoundingClientRect();
    const frame = guide.current.getBoundingClientRect();
    const scale = Math.max(rect.width / player.videoWidth, rect.height / player.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(player.videoWidth, (frame.width + 16) / scale);
    canvas.height = Math.min(player.videoHeight, (frame.height + 16) / scale);
    try {
      canvas.getContext("2d").drawImage(player, (canvas.width - player.videoWidth) / 2,
        (canvas.height - player.videoHeight) / 2);
      canvas.toBlob(blob => {
        if (!dialog.current?.open) return;
        if (blob) onPhoto(blob);
        else { setTaking(false); setError("No se pudo hacer la foto. Elige una de la galería."); }
      }, "image/jpeg", .95);
    } catch {
      setTaking(false);
      setError("No se pudo capturar el ticket. Prueba con una foto de la galería.");
    }
  }

  return <dialog className="ticket-camera" ref={dialog} aria-label="Fotografiar ticket"
    onClose={e => { if (!e.currentTarget.open) onClose(); }}>
    <header><strong>Foto del ticket</strong><button type="button" aria-label="Cerrar cámara" onClick={onClose}><X /></button></header>
    <div className="ticket-view">
      <video ref={video} playsInline muted autoPlay onPlaying={() => setReady(true)} />
      {!error && <div ref={guide} className="ticket-guide" aria-hidden="true"><span>Supermercado</span><span>Total</span></div>}
    </div>
    <p role="status">{error || (ready ? "Encuadra el ticket de arriba abajo. Que se vean el nombre y el total." : "Abriendo la cámara…")}</p>
    <footer>
      <button type="button" onClick={onChoose}><ImagePlus size={20}/>Galería</button>
      <button type="button" className="ticket-shutter" disabled={!ready || taking || !!error} onClick={capture} aria-label="Hacer foto" />
    </footer>
  </dialog>;
}
