import ActionButton from "../ui/Button.jsx";
import React from "react";
import { Clock, Play, Pause, RotateCcw, Plus } from "lucide-react";
import { formatRemaining, getRemainingMs, normalizeTimerStatus } from "../../utils/timerService.js";
import { primeAudio } from "../../utils/notificationService.js";
import { emitOnboardingEvent, ONBOARDING_EVENTS } from "../tour/guidedOnboardingEvents.js";

export default function RecipeTimer({timerKey,timer,durationMs,label,timerMeta,tick,onAction}) {
  void tick;
  const status=normalizeTimerStatus(timer?.status);
  const running=status==="running", paused=status==="paused", done=status==="finished";
  const remaining=timer?getRemainingMs(timer):durationMs;
  const duration=timer?.originalDurationMs??durationMs;
  const start=()=>{primeAudio();onAction(timerKey,paused?"resume":"start",durationMs,timerMeta);emitOnboardingEvent(ONBOARDING_EVENTS.TIMER_STARTED);};
  return <section className="cm-timer rc-timer" data-tour-id="recipe-timer" role="timer" aria-label={`${label}: ${formatRemaining(remaining)} restantes`}>
    <div className="rc-section"><Clock/> Temporizador del paso · {label}</div>
    <div className="rc-timer-display"><strong>{formatRemaining(remaining)}</strong><small>restante</small><span className="rc-state">{running?"En marcha":paused?"Pausado":done?"Terminado":"Preparado"}</span></div>
    <div className="cm-timer-track"><div className="cm-timer-fill" style={{width:`${Math.max(0,Math.min(100,(1-remaining/duration)*100))}%`}}/></div>
    <div className="rc-timer-controls">
      <ActionButton keepLayout variant="primary" type="submit" className="rc-primary" onClick={running?()=>onAction(timerKey,"pause"):start} aria-label={running?"Pausar temporizador":paused?"Reanudar temporizador":"Iniciar temporizador"}>{running?<Pause/>:<Play/>}{running?"Pausar":paused?"Reanudar":done?"Reiniciar":"Iniciar"}</ActionButton>
      <button className="rc-secondary" disabled={!running&&!paused} onClick={()=>onAction(timerKey,"extend")}><Plus/>1 min</button>
      <button className="rc-secondary" onClick={()=>onAction(timerKey,"reset")}><RotateCcw/>Reiniciar</button>
    </div>
  </section>;
}
