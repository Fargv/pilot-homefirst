import ActionButton from "../ui/Button.jsx";
import { stepText } from "../../utils/recipeScaling.js";
import React, { useState } from "react";
import { Plus, ShoppingBasket as Basket, Lightbulb } from "lucide-react";
import RecipeTimer from "./RecipeTimer.jsx";
import { displayIngredientQuantity } from "../../utils/recipeScaling.js";
import { buildTimerId } from "../../utils/timerService.js";

export default function RecipeStepCard({
  step,
  stepNumber,
  totalSteps,
  isComplete,
  timers,
  executionId,
  recipeId,
  timerTick,
  onTimerAction,
  onToggleComplete,
  allIngredients = [],
  baseServings = 4,
  selectedServings = 4,
  checkedIngredients = [],
  onToggleIngredient,
  onAddTimer,
}) {
  const [extraOpen,setExtraOpen]=useState(false);
  const [minutes,setMinutes]=useState(5);
  const { html, detectedTimers, title, tips, stepIngredients } = step;
  const ingredientRefs = Array.isArray(stepIngredients) ? stepIngredients : [];

  return (
    <div className={`cm-step-card${isComplete ? " cm-step-card--done" : ""}`}>

      {/* ── Headline ── */}
      <div className="cm-step-headline">
        <div className="cm-step-num" aria-label={`Paso ${stepNumber} de ${totalSteps}`}>
          {stepNumber}
        </div>
        <div className="cm-step-label-col">
          <div className="cm-step-eyebrow">Paso {stepNumber} de {totalSteps}</div>

        </div>
      </div>

      {/* ── Body ── */}
      <h2 className="cm-step-tag">{title || `Paso ${stepNumber}`}</h2>
      <div className="cm-step-body">
        {html ? (
          <div className="cm-step-html" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p>{stepText(step, allIngredients, baseServings, selectedServings)}</p>
        )}
        {tips && <p className="cm-step-tips"><Lightbulb size={15}/> {tips}</p>}
      </div>

      {/* ── Timer(s) ── */}
      {detectedTimers && detectedTimers.length > 0 ? (
        <div className="cm-step-timers">
          {detectedTimers.map((dt, timerIdx) => {
            const stepIndex = Number.isFinite(step.index) ? step.index : stepNumber - 1;
            const stepId = String(step.id || step.stepId || `step-${stepIndex}`);
            const timerId = String(dt.id || dt.timerId || (detectedTimers.length === 1 ? "default" : `timer-${timerIdx}`));
            const key = buildTimerId({ executionId, stepId, timerId });
            const legacyKey = `${step.index}_${timerIdx}`;
            const activeKey = timers?.[key] ? key : (timers?.[legacyKey] ? legacyKey : key);
            const timerMeta = {
              stepId,
              stepIndex,
              stepTitle: title || `Paso ${stepNumber}`,
              timerId,
              timerLabel: dt.label,
              durationMs: dt.durationSec * 1000,
              originalDurationMs: dt.durationSec * 1000,
            };
            return (
              <RecipeTimer
                key={activeKey}
                timerKey={activeKey}
                timer={timers?.[activeKey] || null}
                durationMs={dt.durationSec * 1000}
                label={dt.label}
                timerMeta={timerMeta}
                tick={timerTick}
                onAction={onTimerAction}
              />
            );
          })}
        </div>
      ) : null}

      {/* ── Per-step ingredients ── */}
      <div className={`cm-step-ing${ingredientRefs.length === 0 ? " cm-step-ing--empty" : ""}`}>
        <div className="cm-step-ing-header">
          <Basket size={16}/>
          <span>Ingredientes para este paso</span>
        </div>
        {ingredientRefs.length > 0 ? (
          <div className="cm-step-ing-list">
            {ingredientRefs.map((ref, idx) => {
              const fullIng = allIngredients.find((ing) =>
                (ref.ingredientId && ing.ingredientId && String(ing.ingredientId) === String(ref.ingredientId)) ||
                normalize(ing.name) === normalize(ref.name)
              );
              const qty = fullIng ? displayIngredientQuantity(fullIng, baseServings, selectedServings) : null;
              const ingredientKey = `${ref.ingredientId || normalize(ref.name) || "ingredient"}-${idx}`;
              const checked = checkedIngredients.includes(ingredientKey);
              return (
                <label key={ingredientKey} className={`cm-step-ing-row${checked ? " is-checked" : ""}`}>
                  <input
                    type="checkbox"
                    className="cm-step-ing-check"
                    checked={checked}
                    onChange={() => onToggleIngredient?.(ingredientKey)}
                  />
                  <span className="cm-step-ing-name">{ref.name}</span>
                  {qty ? <span className="cm-step-ing-qty">{qty}</span> : null}
                </label>
              );
            })}
          </div>
        ) : (
          <p className="cm-step-ing-empty">Este paso no tiene ingredientes vinculados.</p>
        )}
      </div>
      {extraOpen ? <form className="rc-extra-timer" onSubmit={event=>{event.preventDefault();onAddTimer?.(minutes);setExtraOpen(false);}}>
        <label>Minutos <input type="number" min="1" max="480" required value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label>
        <ActionButton keepLayout variant="primary" type="submit" className="rc-primary">Añadir</ActionButton><button type="button" className="rc-secondary" onClick={()=>setExtraOpen(false)}>Cancelar</button>
      </form>:<button className="rc-extra-button" onClick={()=>setExtraOpen(true)}><Plus/>Otro temporizador</button>}
    </div>
  );
}

function normalize(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
