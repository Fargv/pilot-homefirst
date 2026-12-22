import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Play, Plus, X } from "lucide-react";
import icon from "../../assets/brand/Lunchfy_icon.png";
import { useMonetization } from "../monetization.jsx";
import "../landing.css";
import { apiRequest } from "../api.js";

const steps = [
  ["menu", "Elige qué vais a comer", "Busca el pollo al horno en Mi Cocina, pulsa «Programar» y elige el viernes. En Planificación verás el plato y a quién le toca cocinar.", "Pollo al horno programado para el viernes, con Ana como cocinera."],
  ["receta", "Ajusta las raciones", "¿Hoy solo coméis dos? Abre «Ver receta» y ajusta las raciones. Las cantidades cambian contigo. Si la receta tiene pasos guiados, puedes seguirlos mientras cocinas.", "Receta para dos personas con ingredientes y pasos de elaboración."],
  ["compra", "Lleva la lista al súper", "Abre «Lista» para ver los ingredientes de la semana. Comprueba qué tienes en casa, añade lo que falte y ve marcando lo que compras.", "Lista de la compra con los ingredientes del pollo al horno."],
];

const questions = [
  ["¿Cómo empiezo si aún no tengo recetas?", "Al crear tu hogar se añaden platos automáticamente. La selección puede cambiar. En Mi Cocina también puedes guardar los tuyos. Puedes añadir colecciones desde Catálogo y elegir un plato de ahí para estrenar la semana."],
  ["¿Podemos repartirnos los turnos?", "Sí. Si el jueves le toca cocinar a Luis y le viene mal, puede abrir Cambios, elegir su turno de comida y proponer otro. Cuando la otra persona acepta, el menú se actualiza."],
  ["¿Puedo organizar también las cenas?", "Sí, si tu plan incluye cenas. En Planificación puedes alternar entre Comidas y Cenas para organizar cada una por separado."],
  ["¿Qué son los Bites?", "Son puntos que consigues al completar retos. En la sección de recompensas puedes consultar tu saldo y ver qué tienes disponible."],
  ["¿Necesito una invitación?", "Si alguien de casa ya usa Lunchfy, pídele su enlace para unirte al mismo hogar. Durante la beta también puede hacer falta una invitación para crear un hogar nuevo."],
  ["¿Cómo la instalo en el móvil?", "Abre Lunchfy en el navegador. En Safari para iPhone, toca Compartir y «Añadir a pantalla de inicio». En Chrome para Android, busca «Instalar aplicación» o «Añadir a pantalla de inicio» en el menú."],
];

const plans = [
  ["Básico", "Gratis", "Menú semanal de comidas, sugerencias por día y lista de la compra."],
  ["Pro", "4,99 €/mes", "Todo lo del plan básico, más propuestas para la semana completa, cenas y control del presupuesto."],
  ["Premium", "8,99 €/mes", "Todo lo de Pro con usuarios y comensales ilimitados."],
];

function FamilyStory({ story }) {
  if (!story?.quote || !story.author || !story.approved) return null;
  return <figure className="lf-wrap"><blockquote>{story.quote}</blockquote><figcaption>{story.author}</figcaption></figure>;
}

function Brand() {
  return <a className="lf-brand" href="#top"><img alt="" src={icon} width="35" height="40" />Lunchfy</a>;
}

function Tutorial() {
  const dialog = useRef(null);
  const player = useRef(null);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button className="lf-watch" onClick={() => {
        dialog.current.showModal();
        player.current?.play().catch(error => {
          if (error.name === "NotSupportedError") setFailed(true);
          else player.current?.focus();
        });
      }}>
        <Play size={16} fill="currentColor" aria-hidden="true" /> Ver tutorial · 28 s
      </button>
      <dialog className="lf-film" ref={dialog} aria-label="Del menú a la compra" onClose={() => player.current?.pause()}
        onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
        <div>
          <button autoFocus aria-label="Cerrar tutorial" onClick={() => dialog.current.close()}><X /></button>
          {failed ? <p>El vídeo no se ha podido cargar. <a href="#about" onClick={() => dialog.current.close()}>Ver los pasos con imágenes</a></p> :
            <video ref={player} controls playsInline preload="none" onError={() => setFailed(true)}
              aria-label="Tutorial sin sonido con instrucciones en pantalla" src="/media/lunchfy-guia.mp4" />}
        </div>
      </dialog>
    </>
  );
}

export default function LandingPage() {
  const { subscriptionsEnabled } = useMonetization();
  const [step, setStep] = useState(0);
  const [beta, setBeta] = useState(null);
  React.useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/kitchen/beta/status", { authMode: "none", signal: controller.signal })
      .then(data => setBeta(data.betaEnabled))
      .catch(() => setBeta(null));
    return () => controller.abort();
  }, []);
  const signupLabel = beta ? "Tengo invitación" : beta === false ? "Crear cuenta" : "Cómo empezar";
  return (
    <div className="lf" id="top">
      <header className="lf-wrap lf-head">
        <Brand />
        <nav aria-label="Secciones">
          <a href="#about">Cómo funciona</a>
          {subscriptionsEnabled === true && <a href="#precios">Precios</a>}
          <a href="#faq">Preguntas frecuentes</a>
        </nav>
        <Link to="/login" className="lf-login">Iniciar sesión <ArrowRight size={17} /></Link>
      </header>
      <main>
        <section className="lf-wrap lf-hero">
          <div>
            <h1>¿Qué comemos<br /><em>esta semana?</em></h1>
            <p>Elige los platos, reparte los turnos de cocina y lleva al súper la lista que Lunchfy prepara con tus recetas.</p>
            <p>El plan básico es gratuito. {subscriptionsEnabled === true ? <a href="#precios">Consulta los planes de pago</a> : subscriptionsEnabled === false ? "Ahora mismo no necesitas una suscripción." : null}</p>
            {beta && <p><strong>Beta privada.</strong> Para crear un hogar necesitas una invitación. Si ya hay uno en casa, pide el código a tu familia.</p>}
            <div className="lf-actions">
              <Link className="lf-cta" to="/signup">{signupLabel} <ArrowRight size={18} /></Link>
              <Tutorial />
            </div>
          </div>
          <figure>
            <img src="/media/pollo-al-horno.webp" width="1536" height="1024" alt="Pollo al horno con patatas, limón y romero" fetchpriority="high" />
            <figcaption><span>Viernes · Comida</span>Pollo al horno</figcaption>
          </figure>
        </section>

        <section id="about" className="lf-guide">
          <div className="lf-wrap" id="features">
            <div>
              <h2>Del menú a la compra</h2>
              <p>Vamos a preparar pollo al horno para dos.</p>
              {steps.map(([key, title, copy], i) => (
                <div className="lf-step" key={key}>
                  <button aria-pressed={i === step} aria-controls="lf-screen" onClick={() => setStep(i)}>
                    <span>0{i + 1}</span>{title}<ArrowRight size={20} aria-hidden="true" />
                  </button>
                  {step === i && <p>{copy}</p>}
                </div>
              ))}
            </div>
            <div id="lf-screen" aria-live="polite">
              <img src={"/media/guia-" + steps[step][0] + ".webp"} alt={steps[step][3]} width="448" height="840" loading="lazy" />
            </div>
          </div>
        </section>

        {subscriptionsEnabled === true && (
          <section className="lf-wrap lf-plans" id="precios">
            <h2>Planes para tu hogar</h2>
            {plans.map(([name, price, copy]) => (
              <div key={name}><h3>{name}</h3><p>{copy}</p><strong>{price}</strong></div>
            ))}
            <Link to="/signup">{signupLabel} <ArrowRight size={18} /></Link>
          </section>
        )}

        <FamilyStory />
        <section className="lf-wrap lf-faq" id="faq">
          <div><h2>Preguntas frecuentes</h2>
            <a href="/media/lunchfy-tutorial-9x16/index.html" target="_blank" rel="noopener noreferrer">Ver la presentación animada (54 s) ↗</a>
          </div>
          <div><details><summary>¿Cuánto cuesta Lunchfy?<Plus size={19} aria-hidden="true" /></summary>
              <p>El plan básico es gratuito. {subscriptionsEnabled === true ? "Consulta los precios de Pro y Premium en el apartado de planes." : "Las tarifas futuras de la beta aún no están publicadas."} Algunas colecciones se desbloquean por separado.</p></details>
            <details><summary>¿Puedo planificar el fin de semana?<Plus size={19} aria-hidden="true" /></summary><p>En Planificación, pulsa «+S» para añadir el sábado o «+D» para el domingo si aún no aparecen en tu agenda.</p></details>
            {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}<Plus size={19} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}</div>
        </section>
        <section className="lf-end"><h2>¿Qué ponemos el lunes?</h2>
          <Link className="lf-cta" to="/signup">{signupLabel} <ArrowRight size={18} /></Link>
        </section>
      </main>
      <footer className="lf-wrap"><Brand />
        <Link to="/login">Iniciar sesión</Link><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos</Link>
      </footer>
    </div>
  );
}
