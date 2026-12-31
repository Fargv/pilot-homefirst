import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import icon from "../../assets/brand/Lunchfy_icon.png";
import "../landing.css";
import BetaRequestDialog from "./BetaRequestDialog.jsx";

const steps = [
  ["El menú", "Decidido cuando te venga bien", "La semana entera, unos días o día a día. No hay un día obligatorio para planificar ni una forma correcta de hacerlo. Lo dejas pensado cuando puedes y dejas de improvisar a la hora de comer.", "landing-menu", "Planificación del viernes con el plato y el turno de Ana."],
  ["Los turnos", "Que no lo lleve siempre la misma cabeza", "Cada día se ve qué hay y a quién le toca cocinar. Si el plan cambia, se cambia el plato o el turno sin rehacerlo todo y sin discusiones de última hora.", "landing-menu", "Planificación del viernes con el plato y el turno de Ana."],
  ["El cambio", "Si hoy no apetece, se cambia", "Eliges otro plato de tu recetario o de los precargados y la lista se actualiza sola. Cambiar de idea deja de ser otro problema.", "landing-cambio", "Selector de platos abierto desde la tarjeta del viernes."],
  ["La compra", "La lista se hace sola", "Lunchfy junta los ingredientes de los platos elegidos, con cantidades según las personas que comen cada día. En el súper ya no tienes que acordarte de qué faltaba para esos platos.", "guia-compra", "Lista de la compra de Lunchfy con ingredientes y cantidades."]
];

const exampleMeals = [
  ["Lunes", "Pasta con tomate", "Ana", "landing-pasta"],
  ["Martes", "Sopa de verduras", "Luis", "landing-sopa"],
  ["Miércoles", "Tortilla de patatas", "Ana", "landing-tortilla"],
  ["Jueves", "Verduras al horno", "Luis", "landing-verduras"],
  ["Viernes", "Pollo al horno", "Ana", "pollo-al-horno"]
];

const questions = [
  ["¿Tengo que planificar la semana entera?", "No. Puedes decidir la semana, unos días o solo la comida de hoy, cuando te venga bien."],
  ["¿Sirve si vivo solo o no tengo niños?", "Sí. La organización de las comidas ocupa tiempo y cabeza vivas como vivas. Puedes usar Lunchfy tú solo o compartir el plan con otras personas de casa."],
  ["¿Tengo que meter mis recetas para empezar?", "No. Al crear el hogar ya hay platos precargados con receta e ingredientes. Después puedes añadir los tuyos."],
  ["¿Cómo se reparte quién cocina?", "Cada día muestra el plato y quién cocina. El turno se puede cambiar si cambia el plan."],
  ["¿Y las cenas?", "Puedes activar las cenas y planificarlas igual que las comidas. También puedes marcar una cena como sobras."],
  ["¿Cuánto cuesta?", "El plan básico es gratuito. Las tarifas futuras de la beta aún no están publicadas. Algunos packs del Catálogo se desbloquean por separado y muestran su precio antes de elegirlos."],
  ["¿Qué son los Bites?", "Son puntos de Lunchfy que puedes recibir o comprar para desbloquear algunos packs. El coste en Bites aparece en cada pack antes de confirmar."],
  ["¿Cómo entro?", "Ahora estamos en beta privada. Necesitas una invitación para crear un hogar; si alguien de casa ya usa Lunchfy, puede invitarte al suyo."],
  ["¿Se instala en el móvil?", "Sí, es una PWA. Abre Lunchfy en el navegador y añádela a la pantalla de inicio desde Compartir en Safari o desde el menú de Chrome en Android."],
];

function Brand() {
  return <a className="lf-brand" href="#top"><img alt="" src={icon} width="30" height="30" />Lunchfy</a>;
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
  const requestDialog = useRef(null);
  const requestButton = <button type="button" className="lf-request-link" aria-haspopup="dialog"
    onClick={() => requestDialog.current.showModal()}>Solicitar invitación</button>;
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
    document.querySelectorAll(".lf-problem,.lf-tour-head,.lf-cook,.lf-recetario,.lf-week-heading,.lf-collections-heading,.lf-faq,.lf-end").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return (
    <div className="lf" id="top">
      <div className="lf-hero-shell">
        <header className="lf-wrap lf-head lf-hero-head">
          <a className="lf-hero-brand" href="#top"><img src={icon} width="30" height="30" alt="" />Lunchfy</a>
          <nav aria-label="Secciones">
            <a href="#about">Cómo funciona</a>
            <a href="#faq">Preguntas frecuentes</a>
          </nav>
          <Link to="/login" className="lf-login">Iniciar sesión</Link>
        </header>
        <section className="lf-wrap lf-prototype-hero" aria-labelledby="lf-hero-title">
          <div className="lf-hero-copy">
            <h1 id="lf-hero-title">La carga mental de comer, <span>fuera de tu cabeza.</span></h1>
            <p className="lf-hero-lead">Decidir qué se come, qué falta y quién cocina no debería vivir en la cabeza de nadie. Lunchfy lo saca de ahí y lo reparte en casa, planifiques la semana entera, unos días o día a día.</p>
            <div className="lf-hero-actions">
              <Link className="lf-hero-invite" to="/signup">Tengo invitación</Link>
              <a className="lf-hero-secondary" href="#about">Ver cómo funciona</a>
            </div>
            <p className="lf-hero-start">Al crear tu hogar ya tienes platos precargados con receta e ingredientes, listos para empezar sin meter nada a mano.</p>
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
              <h2 id="lf-problem-title">No es cocinar. <span>Es tenerlo todo en la cabeza.</span></h2>
              <p>Entre el trabajo, la casa, los recados y las mil cosas del día, alguien acaba llevando en la cabeza qué hay para comer, qué falta en la nevera y a quién le toca cocinar. Con niños o sin ellos. En pareja, en familia, en piso compartido o viviendo solo. Es frustrante, se repite cada día y casi nunca se ve.</p>
            </div>
            <div className="lf-problem-moments" aria-label="Situaciones cotidianas">
              <div><p>Llegar tarde, abrir la nevera y no tener ni idea de qué cenar.</p></div>
              <div><p>Estar en el súper pensando si quedaba pollo en casa.</p></div>
              <div><p>Acordarte en mitad del trabajo de que hoy no hay nada pensado.</p></div>
              <div><p>Repetir lo mismo de siempre por no pensar otra vez.</p></div>
              <div><p>La pregunta de las 20:47: «¿qué cenamos?»</p></div>
            </div>
          </div>
        </section>

        <section className="lf-origin" aria-labelledby="lf-origin-title">
          <div className="lf-wrap lf-origin-inner">
            <h2 id="lf-origin-title">Nació en casa, porque nos pasaba a nosotros</h2>
            <p>Lunchfy surgió como una necesidad personal en nuestra familia: aligerar esa carga mental de las comidas. Muy pronto vimos que no era solo cosa nuestra. Era el problema de mucha más gente, y nos pedían que compartiéramos nuestra herramienta personal. Por eso la estamos abriendo, poco a poco.</p>
          </div>
        </section>

        <section className="lf-tour-band" id="about">
          <div className="lf-tour lf-wrap" ref={tour}>
            <div className="lf-walk">
              <div className="lf-tour-head"><h2>Una parte menos <span>en la cabeza.</span></h2><p>Planificáis cuando os venga bien; el menú, los turnos y la compra quedan a la vista de todos en casa.</p></div>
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

        <section className="lf-cook" aria-labelledby="lf-cook-title">
          <div className="lf-wrap lf-cook-inner">
            <div className="lf-cook-copy">
              <h2 id="lf-cook-title">Y al cocinar, no haces cuentas</h2>
              <p>Cada paso lleva sus ingredientes con las cantidades ya ajustadas a las personas que comen ese día y su temporizador.</p>
              <div className="lf-cook-points">
                <p>Cambias el número de personas y todo se recalcula en cantidades de cocina legibles.</p>
                <p>Puedes minimizar la receta y sigue visible con el paso y el próximo temporizador mientras usas el resto de la app.</p>
              </div>
            </div>
            <figure className="lf-cook-phone" aria-label="Ejemplo del modo cocina de Pollo al horno, basado en la receta incluida en Lunchfy">
              <div className="lf-cook-screen">
                <div className="lf-cook-screen-head"><strong>Pollo al horno</strong><span>Paso 3 de 4</span><div className="lf-cook-progress"><span /></div></div>
                <div className="lf-cook-screen-body">
                  <small>Para 2 personas</small>
                  <h3>Hornea</h3>
                  <p>Hornea a 200 ºC hasta que el pollo esté dorado y las patatas tiernas.</p>
                  <div className="lf-cook-timer"><span>Temporizador del paso · Horneado</span><strong>45:00</strong><small>En marcha</small></div>
                  <div className="lf-cook-ingredients"><strong>Ingredientes para este paso</strong><span>Muslos de pollo <b>2 unidades</b></span></div>
                </div>
                <div className="lf-cook-screen-foot">Anterior <strong>Completar paso</strong></div>
              </div>
            </figure>
          </div>
        </section>

        <section className="lf-recetario" aria-labelledby="lf-recetario-title">
          <div className="lf-wrap lf-recetario-inner">
            <div className="lf-recetario-copy">
              <h2 id="lf-recetario-title">Vuestras recetas, en un solo sitio</h2>
              <p>Empiezas con platos precargados con receta e ingredientes, sin meter nada a mano.</p>
              <p>Después guardas los tuyos, marcas favoritos y cambias cualquier día por otro plato sin rehacer la semana.</p>
            </div>
            <div className="lf-recetario-screen" aria-label="Ejemplo de platos del Recetario de Lunchfy">
              <div className="lf-recetario-head"><strong>Mi Cocina</strong><span>Recetario</span></div>
              <div className="lf-recetario-grid">{exampleMeals.map(([,meal,,image],index) => <article key={meal}>
                <img src={`/media/${image}.webp`} width="1536" height="1024" alt="" loading="lazy" />
                <div><strong>{meal}</strong><span>{index === 4 ? "65 min" : "Tiempo sin indicar"}</span></div>
                <span className="lf-recetario-heart" aria-label="Favorito del hogar">♡</span>
              </article>)}</div>
            </div>
          </div>
        </section>

        <section className="lf-collections" aria-labelledby="lf-collections-title">
          <div className="lf-wrap lf-collections-inner">
            <div className="lf-collections-heading"><h2 id="lf-collections-title">Platos nuevos cuando te apetezcan</h2><p>Añades colecciones al recetario y colocas sus platos por separado, cuando quieras: un día o varios, mezclados con los tuyos. No tienes que seguir un menú cerrado.</p></div>
            <Link to="/signup" className="lf-collections-link">Entrar para ver el Catálogo</Link>
          </div>
        </section>

        <section className="lf-week-example" id="semana" aria-labelledby="lf-week-title">
          <div className="lf-wrap lf-week-inner">
            <div className="lf-week-heading"><h2 id="lf-week-title">Una semana decidida se ve así</h2><p>Un ejemplo con cinco comidas y turnos de cocina. Podéis planificar la semana, unos días o día a día, cuando os venga bien.</p></div>
            <div className="lf-week-grid">{exampleMeals.map(([day,meal,cook,image]) => <figure key={day}>
              <img src={`/media/${image}.webp`} width="1536" height="1024" alt={meal} loading="lazy" />
              <figcaption><small>{day}</small><strong>{meal}</strong><span>Cocina {cook}</span></figcaption>
            </figure>)}</div>
          </div>
        </section>

        <section className="lf-faq" id="faq">
          <div className="lf-wrap lf-faq-inner">
            <div><h2>Antes de entrar, lo que pregunta todo el mundo</h2><p>Si te queda alguna duda, puedes preguntarnos dentro.</p><Link className="lf-faq-cta" to="/signup">Tengo invitación</Link></div>
            <div>{questions.map(([question, answer]) => <details key={question}>
              <summary>{question}<Plus size={18} aria-hidden="true" /></summary><p>{answer}</p>
              {question === "¿Cómo entro?" && requestButton}
            </details>)}</div>
          </div>
        </section>
        <section className="lf-end"><div className="lf-wrap"><h2>Saca las comidas de tu cabeza</h2>
          <p>Estamos abriendo Lunchfy poco a poco, con invitación, para cuidar la beta y escuchar a las primeras casas que lo usan. Si tienes invitación, entra y deja la próxima comida pensada.</p>
          <div className="lf-request-actions"><Link className="lf-hero-invite" to="/signup">Tengo invitación</Link>
            {requestButton}</div></div>
        </section>
      </main>
      <BetaRequestDialog dialogRef={requestDialog} />
      <footer className="lf-wrap"><Brand />
        <Link to="/login">Iniciar sesión</Link><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos</Link>
      </footer>
    </div>
  );
}
