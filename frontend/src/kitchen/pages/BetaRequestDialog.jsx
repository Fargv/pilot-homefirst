import React, { useRef, useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../api.js";

const fields = [
  { name: "name", label: "Nombre", autoComplete: "name", maxLength: 80 },
  { name: "email", label: "Correo electrónico", type: "email", autoComplete: "email", maxLength: 254 },
  { name: "household", label: "¿Para quién sería?", options: ["Solo para mí", "En pareja", "En familia", "Piso compartido"] },
  { name: "people", label: "¿Cuántas personas comerían normalmente?", options: ["1", "2", "3", "4", "5", "6", "7", "8 o más"] },
  { name: "routine", label: "¿Cómo lo resolvéis ahora?", options: [
    "Improvisamos cada día", "Lo lleva una persona en la cabeza", "Papel o notas en el móvil",
    "Otra app", "Planificamos sin problema"
  ] }
];

export default function BetaRequestDialog({ dialogRef }) {
  const [errors, setErrors] = useState({});
  const [length, setLength] = useState(0);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const formRef = useRef(null);

  function accessibility(name) {
    return { name, "aria-invalid": !!errors[name], "aria-describedby": errors[name] ? name + "-error" : undefined };
  }

  function errorFor(name) {
    return errors[name] && <span className="lf-error" role="alert" id={name + "-error"}>{errors[name]}</span>;
  }

  function showErrors(messages) {
    setErrors(messages);
    requestAnimationFrame(() => formRef.current?.elements.namedItem(Object.keys(messages)[0])?.focus());
  }

  async function submit(event) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.consent = form.elements.consent.checked;
    const messages = {};
    for (const field of fields) {
      if (!data[field.name]?.trim()) messages[field.name] = field.options ? "Elige una opción." : "Completa este campo.";
    }
    if (!form.elements.email.validity.valid) messages.email = "Escribe un correo electrónico válido.";
    if (!data.consent) messages.consent = "Necesitamos tu consentimiento para gestionar la solicitud.";
    if (Object.keys(messages).length) return showErrors(messages);
    setErrors({});
    setSending(true);
    try {
      await apiRequest("/api/kitchen/beta/requests", {
        method: "POST", authMode: "none", body: JSON.stringify(data)
      });
      setDone(true);
      dialogRef.current?.scrollTo(0, 0);
    } catch (error) {
      showErrors(error.body?.fields || { general: error.status === 429
        ? "Has hecho varios intentos. Vuelve a probar en una hora."
        : "No hemos podido confirmar el envío. Inténtalo de nuevo." });
    } finally {
      setSending(false);
    }
  }

  return <dialog ref={dialogRef} className="lf-request" aria-labelledby="request-title"
    onClose={() => { if (done) { setDone(false); setLength(0); } }}>
    <button className="lf-dismiss" type="button" aria-label="Cerrar" onClick={() => dialogRef.current.close()}><X size={21} /></button>
    <h2 id="request-title">Pide tu invitación</h2>
    {done ? <div role="status">
      <p>Solicitud recibida. Si encaja con esta fase de la beta, te escribiremos a tu correo con la invitación.</p>
      <p>Si ese correo puede recibir invitación, te escribiremos.</p>
    </div> : <>
      <p>Estamos abriendo Lunchfy poco a poco. Déjanos tus datos y, si encaja con esta fase de la beta, te enviamos una invitación por correo.</p>
      <form ref={formRef} onSubmit={submit} noValidate>
        <input hidden tabIndex={-1} autoComplete="off" name="website" />
        {fields.map(({ name, label, options, ...props }) => <label key={name}>
          {label}
          {options ? <select required {...accessibility(name)} defaultValue="">
            <option value="" disabled>Elige una opción</option>
            {options.map(option => <option key={option}>{option}</option>)}
          </select> : <input required {...props} {...accessibility(name)} />}
          {errorFor(name)}
        </label>)}
        <label>Cuéntanos en una frase qué te gustaría que Lunchfy te quitara de la cabeza
          <textarea {...accessibility("message")} rows={2} maxLength={280} onChange={event => setLength(event.target.value.length)} />
          <small>Opcional · {length}/280</small>
          {errorFor("message")}
        </label>
        <div>
          <label className="lf-consent"><input type="checkbox" required {...accessibility("consent")} />
            <span>Acepto que Lunchfy use estos datos solo para gestionar mi solicitud de invitación y escribirme sobre ella. <a href="/privacidad" target="_blank" rel="noopener">Privacidad</a></span>
          </label>
          {errorFor("consent")}
        </div>
        {errorFor("general")}
        <button type="submit" className="lf-faq-cta" disabled={sending} aria-live="polite">{sending ? "Enviando…" : "Enviar solicitud"}</button>
      </form>
    </>}
  </dialog>;
}
