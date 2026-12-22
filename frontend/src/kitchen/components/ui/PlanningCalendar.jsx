import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueries } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useDialogFocus } from "../../hooks/useDialogFocus.js";
import { localDay, mondayOf, shiftDay } from "../../utils/calendar.js";
import { planningQuery } from "../../queryClient.js";
import "./planning-calendar.css";

const monthName = new Intl.DateTimeFormat("es", { month: "long", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("es", { dateStyle: "long", timeZone: "UTC" });

export default function PlanningCalendar({ anchor, selectedWeek, user, onSelect, onClose }) {
  const [origin] = useState(selectedWeek);
  const [bounds, setBounds] = useState([-12, 12]);
  const [visible, setVisible] = useState([]);
  const [closing, setClosing] = useState(false);
  const scroll = useRef(null);
  const anchorHeight = useRef(0);
  const initialized = useRef(false);
  const today = localDay();
  const current = mondayOf(today);
  const close = () => setClosing(true);
  const dialog = useDialogFocus(true, close);
  const weeks = useMemo(() => Array.from({ length: bounds[1] - bounds[0] + 1 },
    (_, i) => shiftDay(origin, (i + bounds[0]) * 7)), [origin, bounds]);
  const queries = useQueries({ queries: visible.map(week => ({ ...planningQuery(week, user), staleTime: 30000 })) });
  const planned = new Set(queries.flatMap(q => (q.data?.plan?.days || [])
    .filter(day => day.mainDishId || day.isLeftovers).map(day => day.date.slice(0, 10))));

  useLayoutEffect(() => {
    const place = () => {
      const rect = anchor.current.getBoundingClientRect();
      const panel = dialog.current;
      const top = rect.bottom + 6;
      panel.style.setProperty("--cal-left", Math.max(12, Math.min(rect.left, innerWidth - 396)) + "px");
      panel.style.setProperty("--cal-top", top + "px");
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor, dialog]);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!initialized.current) {
      const row = el.querySelector('[aria-pressed="true"]');
      el.scrollTop = row.offsetTop - (el.clientHeight - row.offsetHeight) / 2;
      initialized.current = true;
    } else if (anchorHeight.current) {
      el.scrollTop += el.scrollHeight - anchorHeight.current;
      anchorHeight.current = 0;
    }
    const seen = new Set();
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const week = entry.target.dataset.week;
        if (entry.isIntersecting) seen.add(week);
        else seen.delete(week);
      });
      setVisible([...seen].sort());
    }, { root: el, rootMargin: "48px 0px" });
    el.querySelectorAll("[data-week]").forEach(row => observer.observe(row));
    return () => observer.disconnect();
  }, [weeks]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; anchor.current?.focus({ preventScroll: true }); };
  }, [anchor]);

  function extend(e) {
    const el = e.currentTarget;
    if (el.scrollTop < 120 && !anchorHeight.current) {
      anchorHeight.current = el.scrollHeight;
      setBounds(([first, last]) => [first - 12, last]);
    } else if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) {
      setBounds(([first, last]) => [first, last + 12]);
    }
  }
  function choose(week) {
    if (closing) return;
    close();
    onSelect(week);
  }
  return createPortal(<div className={"plan-cal-layer" + (closing ? " closing" : "")}>
    <div aria-hidden="true" className="plan-cal-backdrop" onClick={close} />
    <section className="plan-cal" ref={dialog} role="dialog" aria-modal="true" aria-label="Ir a una semana" tabIndex={-1}
      onAnimationEnd={e => { if (closing && e.target === e.currentTarget && e.animationName.includes("out")) onClose(); }}>
      <div className="plan-cal-head">
        <h2>Ir a una semana</h2>
        {selectedWeek !== current && <button className="plan-cal-today-btn" onClick={() => choose(current)}>Volver a hoy</button>}
        <button className="plan-cal-close" aria-label="Cerrar calendario" onClick={close}><X size={17} /></button>
      </div>
      <p>Toca una semana para ir a su lunes.</p>
      <div className="plan-cal-labels" aria-hidden="true">{["L","M","X","J","V","S","D"].map(label => <span key={label}>{label}</span>)}</div>
      <div className="plan-cal-scroll" ref={scroll} onScroll={extend}>
        {weeks.map((week, i) => {
          const monday = new Date(week + "T00:00:00Z");
          return <React.Fragment key={week}>
            {week.slice(0,7) !== weeks[i-1]?.slice(0,7) && <h3>{monthName.format(monday)} <span>{week.slice(0,4)}</span></h3>}
            <button type="button" className="plan-cal-week" data-week={week} data-current={week === current}
              aria-pressed={week === selectedWeek} aria-label={"Semana del " + fullDate.format(monday)} onClick={() => choose(week)}>
              {Array.from({ length: 7 }, (_, j) => {
                const iso = shiftDay(week, j);
                return <span key={iso} className="plan-cal-cell" data-planned={planned.has(iso)} data-today={iso === today}
                  aria-label={fullDate.format(new Date(iso + "T00:00:00Z")) + (planned.has(iso) ? ", con plato" : "")}>
                  <span>{Number(iso.slice(8))}</span></span>;
              })}
            </button>
          </React.Fragment>;
        })}
      </div>
    </section>
  </div>, document.body);
}
