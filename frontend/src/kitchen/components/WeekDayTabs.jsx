import React from "react";
import { usePillGlide } from "../hooks/usePillGlide.js";

const DAY_ABBR = ["D", "L", "M", "X", "J", "V", "S"];
const DAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function parseDayKey(isoKey) {
  const [year, month, day] = String(isoKey || "").split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDayAbbr(isoKey) {
  const date = parseDayKey(isoKey);
  return date ? DAY_ABBR[date.getDay()] : "?";
}

function getDayLong(isoKey) {
  const date = parseDayKey(isoKey);
  return date ? DAY_LONG[date.getDay()] : "";
}

export default function WeekDayTabs({
  days = [],
  selectedDay,
  onSelectDay,
  weekendChips = null,
}) {
  const glide = usePillGlide(selectedDay);
  const hasSat = weekendChips?.hasSaturday ?? false;
  const hasSun = weekendChips?.hasSunday ?? false;
  const busy = weekendChips?.busy ?? false;
  const canAddWeekend = Boolean(weekendChips) && (!hasSat || !hasSun);

  return (
    <div ref={glide} className="kitchen-weekday-tabs lf-glide" role="tablist" aria-label="Días de la semana">
      {days.map((day) => {
        const dayKey = day?.date?.slice(0, 10);
        if (!dayKey) return null;
        const abbr = getDayAbbr(dayKey);
        const long = getDayLong(dayKey);
        const isActive = selectedDay === dayKey;
        const hasDish = Boolean(day.mainDishId || day.isLeftovers);
        return (
          <button
            key={dayKey}
            type="button"
            role="tab"
            tabIndex={isActive || !selectedDay && day === days[0] ? 0 : -1}
            onKeyDown={event => {
              const tabs = Array.from(glide.current.querySelectorAll('[role="tab"]'));
              const i = tabs.indexOf(event.currentTarget);
              const next = {Home:0, End:tabs.length-1, ArrowLeft:(i+tabs.length-1)%tabs.length, ArrowRight:(i+1)%tabs.length}[event.key];
              if (typeof next !== "number") return;
              event.preventDefault();
              tabs[next].focus();
              tabs[next].click();
            }}
            aria-selected={isActive}
            aria-label={`${long}, ${hasDish ? "plato asignado" : "sin plato"}`}
            title={long}
            data-swap-tab={dayKey}
            className={`kitchen-weekday-tab${isActive ? " is-active" : ""}`}
            onClick={event => onSelectDay(dayKey, event.detail === 0)}
          >
            {abbr}<span className={`lf-day-assigned${hasDish ? " is-assigned" : ""}`} aria-hidden="true"/>
          </button>
        );
      })}
      {canAddWeekend && [["saturday","sábado",hasSat],["sunday","domingo",hasSun]].map(([key,name,exists]) =>
        exists ? null : <button key={key} type="button" className="kitchen-weekend-chip kitchen-weekend-chip-add"
          disabled={busy} title={"Añadir "+name+" a la semana"} aria-label={"Añadir "+name+" a la semana"}
          onClick={()=>weekendChips.onAddWeekend ? weekendChips.onAddWeekend([key]) :
            (key==="saturday"?weekendChips.onAddSat:weekendChips.onAddSun)?.()}>+{name[0].toUpperCase()}</button>)}
    </div>
  );
}
