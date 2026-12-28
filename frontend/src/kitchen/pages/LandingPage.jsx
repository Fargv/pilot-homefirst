import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Play, Plus, X } from "lucide-react";
import icon from "../../assets/brand/Lunchfy_icon.png";
import { useMonetization } from "../monetization.jsx";
import "../landing.css";
import { apiRequest } from "../api.js";

const steps = [
  ["El menú", "Decidid quién cocina cada día", "El viernes hay pollo con verduras y cocina Ana. De un vistazo veis qué día os toca y para cuántos hay que cocinar.", "landing-menu", "Planificación del viernes con el plato y el turno de Ana."],
  ["El cambio", "Si el plan cambia, otro plato y a seguir", "Tocad «Cambiar plato» y buscad una receta de vuestro hogar. También podéis pedir una sugerencia. El resto de la semana se queda como estaba.", "landing-cambio", "Selector de platos abierto desde la tarjeta del viernes."],
  ["La compra", "Al súper con la lista ya hecha", "Lunchfy reúne los ingredientes de los platos planificados con sus cantidades. Añadid lo que falte y marcad lo que ya está en el carro.", "guia-compra", "Lista de la compra de Lunchfy con ingredientes y cantidades."]
];

const exampleMeals = [
  ["Lunes", "Pasta con tomate", "Ana", "landing-pasta"],
  ["Martes", "Sopa de verduras", "Luis", "landing-sopa"],
  ["Miércoles", "Tortilla de patatas", "Ana", "landing-tortilla"],
  ["Jueves", "Verduras al horno", "Luis", "landing-verduras"],
  ["Viernes", "Pollo al horno", "Ana", "pollo-al-horno"]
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

function DemoScreen({ file, alt, mobile = false }) {
  return <div className={mobile ? "lf-step-mobile-frame" : "lf-demo-frame"}>
    <img src={`/media/${file}.webp`} alt={alt} width="390" height="844" loading="lazy" />
    {file === "landing-menu" && <div className="lf-demo-screen-top" aria-hidden="true"><span className="lf-hero-phone-mark">L</span><strong>Planificación</strong><span>···</span><span className="lf-hero-phone-avatar">AN</span></div>}
  </div>;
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
        <Play size={16} fill="currentColor" aria-hidden="true" /> Ver el tutorial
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
  const tour = useRef(null);
  React.useEffect(() => {
    const wide = matchMedia("(min-width: 781px)");
    const root = tour.current;
    const rows = [...root.querySelectorAll(".lf-step")];
    let frame = 0;
    function sync() {
      frame = 0;
      if (!wide.matches) return;
      const line = innerHeight * .58;
      const current = rows.filter(row => row.getBoundingClientRect().top <= line).length;
      setStep(Math.max(0, current - 1));
    }
    const queue = () => { if (!frame) frame = requestAnimationFrame(sync); };
    sync();
    window.addEventListener("scroll", queue, { passive:true });
    window.addEventListener("resize", queue);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", queue); window.removeEventListener("resize", queue); };
  }, []);
  React.useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting, boundingClientRect }) => {
      if (!isIntersecting) return;
      observer.unobserve(target);
      if (boundingClientRect.top < innerHeight * .35) return;
      [...target.children].slice(0, 2).forEach((el,i) => el.animate([{opacity:.76, transform:"translateY(5px)"},{opacity:1,transform:"none"}], { duration:190,delay:i*30,easing:"ease-out" }));
    }));
    document.querySelectorAll(".lf-problem,.lf-tour-head,.lf-faq,.lf-end").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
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
      <div className="lf-hero-shell">
        <header className="lf-wrap lf-head lf-hero-head">
          <a className="lf-hero-brand" href="#top"><span aria-hidden="true">L</span>Lunchfy</a>
          <nav aria-label="Secciones">
            <a href="#about">Cómo funciona</a>
            <a href="#faq">Preguntas frecuentes</a>
          </nav>
          <Link to="/login" className="lf-login">Iniciar sesión</Link>
        </header>
        <section className="lf-wrap lf-prototype-hero" aria-labelledby="lf-hero-title">
          <div className="lf-hero-copy">
            <h1 id="lf-hero-title">¿Qué comemos esta semana? <span>Resuelto el domingo.</span></h1>
            <p className="lf-hero-lead">Elegid los platos, repartid quién cocina cada día y llevad al súper la lista que Lunchfy prepara con las recetas de vuestro hogar.</p>
            <p className="lf-hero-start">Al crear el hogar ya tendréis platos con sus recetas e ingredientes, listos para planificar la primera semana.</p>
            <p className="lf-hero-beta">Lunchfy está en beta privada. Para crear un hogar hace falta invitación.</p>
            <div className="lf-hero-actions">
              <Link className="lf-hero-invite" to="/signup">Tengo invitación</Link>
              <a className="lf-hero-secondary" href="#about">Ver cómo funciona</a>
            </div>
          </div>
          <div className="lf-hero-composition">
            <img className="lf-hero-food" src="/media/pollo-al-horno.webp" width="1536" height="1024" alt="Pollo asado con verduras" fetchPriority="high" />
            <figure className="lf-hero-pasta">
              <img src="/media/landing-pasta.webp" width="1536" height="1024" alt="Pasta con tomate y albahaca" />
              <figcaption><strong>Lunes · Pasta con tomate</strong><span>Cocina Ana para cuatro</span></figcaption>
            </figure>
            <div className="lf-hero-phone" aria-label="Vista de Planificación en Lunchfy">
              <img src="/media/landing-menu.webp" width="390" height="844" alt="Semana planificada con el plato del viernes y quién cocina" />
              <div className="lf-hero-phone-top" aria-hidden="true"><span className="lf-hero-phone-mark">L</span><strong>Planificación</strong><span className="lf-hero-phone-more">···</span><span className="lf-hero-phone-avatar">AN</span></div>
            </div>
          </div>
        </section>
      </div>
      <main>
        <section className="lf-meal-strip" aria-label="Platos de una semana de ejemplo">
          <div className="lf-meal-track">
            {[0, 1].map(repeat => <div className="lf-meal-set" key={repeat} aria-hidden={repeat === 1}>
              {exampleMeals.map(([day, meal, cook, image]) => <div className="lf-meal" key={day}>
                <img src={`/media/${image}.webp`} width="1536" height="1024" alt="" loading="lazy" />
                <span><small>{day}</small><strong>{meal}</strong><span>Cocina {cook}</span></span>
              </div>)}
            </div>)}
          </div>
        </section>

        <section className="lf-problem" aria-labelledby="lf-problem-title">
          <div className="lf-wrap lf-problem-grid">
            <div className="lf-problem-copy">
              <h2 id="lf-problem-title">La pregunta que arruina la tarde, <span>cada tarde</span></h2>
              <p>No es cocinar. Es decidir, comprar y acordarse de quién le tocaba, todos los días, con hambre. <strong>Lunchfy mueve esa decisión a un solo momento de la semana.</strong></p>
              <ul>
                <li><strong>Menú decidido</strong><span>Comidas y cenas de lunes a viernes, y el fin de semana si queréis.</span></li>
                <li><strong>Turnos claros</strong><span>Cada día dice quién cocina y para cuántos.</span></li>
                <li><strong>Lista hecha</strong><span>Los ingredientes de vuestros platos, con cantidades, en el móvil.</span></li>
              </ul>
            </div>
            <div className="lf-problem-moments" aria-label="Situaciones cotidianas">
              <div><small>Martes, 20:47 · En casa</small><strong>«¿Qué cenamos?»</strong><p>Nadie ha comprado nada. La nevera tiene huevos, un yogur y buenas intenciones.</p></div>
              <div><small>Miércoles · En el súper</small><strong>«La lista estaba en un papel…»</strong><p>En la encimera. Y el pollo del viernes, sin comprar.</p></div>
              <div><small>Jueves · Otra vez</small><strong>«Pollo. Tercer día.»</strong><p>Cuando no se decide, se repite. Y cocina siempre la misma persona.</p></div>
            </div>
          </div>
        </section>

        <section className="lf-tour-band" id="about">
          <div className="lf-tour lf-wrap" ref={tour}>
            <div className="lf-walk">
              <div className="lf-tour-head"><h2>Así se entra. <span>Así se come.</span></h2><p>Tres pantallas y la semana queda cerrada. Así se ve dentro de la app.</p></div>
              {steps.map(([key,title,copy,file,alt]) => <section key={key} className="lf-step">
                <div><small>{key}</small><h3>{title}</h3><p>{copy}</p></div>
                <DemoScreen file={file} alt={alt} mobile />
              </section>)}
            </div>
            <div className="lf-demo" aria-live="polite">
              <figure className="lf-phone"><DemoScreen key={step} file={steps[step][3]} alt={steps[step][4]} /></figure>
            </div>
          </div>
        </section>

        {subscriptionsEnabled === true && (
          <section className="lf-wrap lf-plans" id="precios">
            <h2>Planes para tu hogar</h2>
            {plans.map(([name, price, copy]) => (
              <div key={name}><h3>{name}</h3><p>{copy}</p><strong>{price}</strong></div>
            ))}
            <Link to="/signup">{signupLabel}</Link>
          </section>
        )}

        <FamilyStory />
        <section className="lf-wrap lf-faq" id="faq">
          <div><h2>Preguntas frecuentes</h2>
            <a href="/media/lunchfy-tutorial-9x16/index.html" target="_blank" rel="noopener noreferrer">Ver la presentación animada</a>
          </div>
          <div><details><summary>¿Cuánto cuesta Lunchfy?<Plus size={19} aria-hidden="true" /></summary>
              <p>El plan básico es gratuito. {subscriptionsEnabled === true ? "Consulta los precios de Pro y Premium en el apartado de planes." : "Las tarifas futuras de la beta aún no están publicadas."} Algunas colecciones se desbloquean por separado.</p></details>
            <details><summary>¿Puedo planificar el fin de semana?<Plus size={19} aria-hidden="true" /></summary><p>En Planificación, toca el sábado o el domingo con el signo «+» y elige qué días añadir.</p></details>
            {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}<Plus size={19} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}</div>
        </section>
        <section className="lf-end"><h2>Organiza el menú con tu familia</h2>
          <Link className="lf-cta" to="/signup">{signupLabel}</Link>
        </section>
      </main>
      <footer className="lf-wrap"><Brand />
        <Link to="/login">Iniciar sesión</Link><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos</Link>
      </footer>
    </div>
  );
}
