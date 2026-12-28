import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import icon from "../../assets/brand/Lunchfy_icon.png";
import "../landing.css";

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

// Titles and dishes are from the catalog data kept in this repository. Availability and
// unlock conditions are intentionally left to the authenticated Catalog page.
const exampleCollections = [
  ["8 platos mediterráneos", "Pasta al pesto, pollo al limón y más platos para variar la semana.", "landing-pasta"],
  ["10 platos mexicanos", "Tacos de pollo, enchiladas verdes y sopa de tortilla.", "landing-tacos"],
  ["6 tapas españolas de siempre", "Tortilla española, patatas bravas y pan con tomate.", "landing-tortilla"]
];

const questions = [
  ["¿Cuánto cuesta Lunchfy?", "El plan básico es gratuito. Las tarifas futuras de la beta aún no están publicadas. Algunas colecciones del Catálogo se desbloquean por separado; verás sus condiciones antes de elegirlas."],
  ["¿Puedo planificar el fin de semana?", "Sí. En Planificación puedes añadir el sábado, el domingo o ambos. También puedes dejar activada la preferencia para que aparezcan por defecto."],
  ["¿Cómo empiezo si aún no tengo recetas?", "Al crear el hogar se añaden platos con sus recetas e ingredientes, listos para planificar desde el primer día. En Mi Cocina podéis guardar también los vuestros."],
  ["¿Podemos repartirnos los turnos?", "Sí. En cada día del menú podéis indicar quién cocina y para cuántas personas, y cambiarlo si el plan cambia."],
  ["¿Puedo organizar también las cenas?", "Sí, si vuestro plan incluye cenas. En Planificación podéis alternar entre Comidas y Cenas."],
  ["¿Qué son los Bites?", "Son puntos que podéis conseguir dentro de Lunchfy. Si una colección permite desbloquearse con Bites, veréis el coste en el Catálogo."],
  ["¿Necesito una invitación?", "Durante la beta privada hace falta invitación para crear un hogar. Si alguien de casa ya usa Lunchfy, pídele su enlace para unirte al mismo hogar."],
  ["¿Cómo la instalo en el móvil?", "Abre Lunchfy en el navegador. En Safari para iPhone, toca Compartir y «Añadir a pantalla de inicio». En Chrome para Android, busca «Instalar aplicación» o «Añadir a pantalla de inicio» en el menú."],
];

function Brand() {
  return <a className="lf-brand" href="#top"><img alt="" src={icon} width="35" height="40" />Lunchfy</a>;
}

function DemoScreen({ file, alt, mobile = false, imageRef }) {
  return <div className={mobile ? "lf-step-mobile-frame" : "lf-demo-frame"}>
    <img ref={imageRef} src={`/media/${file}.webp`} alt={alt} width="390" height="844" loading={mobile ? "lazy" : "eager"} />
    {file === "landing-menu" && <div className="lf-demo-screen-top" aria-hidden="true"><span className="lf-hero-phone-mark">L</span><strong>Planificación</strong><span>···</span><span className="lf-hero-phone-avatar">AN</span></div>}
  </div>;
}

export default function LandingPage() {
  const [step, setStep] = useState(0);
  const tour = useRef(null);
  const demoImage = useRef(null);
  React.useEffect(() => {
    steps.forEach(([, , , file]) => { const image = new Image(); image.src = `/media/${file}.webp`; });
  }, []);
  React.useLayoutEffect(() => {
    const image = demoImage.current;
    if (!image || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const currentOpacity = Number.parseFloat(getComputedStyle(image).opacity) || 1;
    image.getAnimations().forEach(animation => animation.cancel());
    image.animate(
      [{ opacity: Math.min(currentOpacity, .9), transform: "translateY(4px)" }, { opacity: 1, transform: "none" }],
      { duration: 200, easing: "ease-out" }
    );
  }, [step]);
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
    document.querySelectorAll(".lf-problem,.lf-tour-head,.lf-week-heading,.lf-collections-heading,.lf-faq,.lf-end").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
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
        <section className="lf-meal-strip" aria-label="Platos de una semana de ejemplo; desplaza horizontalmente para verlos todos" tabIndex="0">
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
              <figure className="lf-phone"><DemoScreen file={steps[step][3]} alt={steps[step][4]} imageRef={demoImage} /></figure>
            </div>
          </div>
        </section>

        <section className="lf-week-example" id="semana" aria-labelledby="lf-week-title">
          <div className="lf-wrap lf-week-inner">
            <div className="lf-week-heading"><h2 id="lf-week-title">Una semana decidida se ve así</h2><p>Un ejemplo con cinco comidas y turnos de cocina. En vuestro hogar pondréis vuestros platos.</p></div>
            <div className="lf-week-grid">{exampleMeals.map(([day,meal,cook,image]) => <figure key={day}>
              <img src={`/media/${image}.webp`} width="1536" height="1024" alt={meal} loading="lazy" />
              <figcaption><small>{day}</small><strong>{meal}</strong><span>Cocina {cook}</span></figcaption>
            </figure>)}</div>
          </div>
        </section>

        <section className="lf-collections" aria-labelledby="lf-collections-title">
          <div className="lf-wrap lf-collections-inner">
            <div className="lf-collections-heading"><h2 id="lf-collections-title">Colecciones para variar el menú</h2><p>Platos agrupados por cocina. Estos son ejemplos del Catálogo; consulta allí su disponibilidad y las condiciones para añadirlos.</p></div>
            <div className="lf-collections-grid">{exampleCollections.map(([title,copy,image]) => <article key={title}>
              <img src={`/media/${image}.webp`} width="1536" height="1024" alt="" loading="lazy" />
              <div><h3>{title}</h3><p>{copy}</p></div>
            </article>)}</div>
            <Link to="/signup" className="lf-collections-link">Entrar para ver el Catálogo</Link>
          </div>
        </section>

        <section className="lf-faq" id="faq">
          <div className="lf-wrap lf-faq-inner">
            <div><h2>Antes de entrar, lo que pregunta todo el mundo</h2><p>Si tu pregunta no está aquí, entra con tu invitación y pregúntanos dentro.</p><Link className="lf-faq-cta" to="/signup">Tengo invitación</Link></div>
            <div>{questions.map(([question, answer]) => <details key={question}>
              <summary>{question}<Plus size={18} aria-hidden="true" /></summary><p>{answer}</p>
            </details>)}</div>
          </div>
        </section>
        <section className="lf-end"><div className="lf-wrap"><h2>Organiza el menú con tu familia</h2>
          <p>Estamos en beta privada y entramos por invitación. Si ya tienes la tuya, puedes empezar a preparar la próxima semana.</p>
          <Link className="lf-hero-invite" to="/signup">Tengo invitación</Link></div>
        </section>
      </main>
      <footer className="lf-wrap"><Brand />
        <Link to="/login">Iniciar sesión</Link><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos</Link>
      </footer>
    </div>
  );
}
