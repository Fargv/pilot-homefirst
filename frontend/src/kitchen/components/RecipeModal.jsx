import ActionButton from "./ui/Button.jsx";
import CategoryThumbnail from "./CategoryThumbnail.jsx";
import React, { useEffect, useState } from "react";
import { ShoppingBasket as Basket, ChefHat, Clock, ListOrdered, Minus, Plus, X } from "lucide-react";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { useCookingSession } from "../contexts/CookingSessionContext.jsx";
import { getInitialServings, getRecipeBaseServings, displayIngredientQuantity, stepText } from "../utils/recipeScaling.js";
import { estimateTotalDuration, parseRecipeSteps } from "../utils/recipeStepParser.js";
import { emitOnboardingEvent, ONBOARDING_EVENTS } from "./tour/guidedOnboardingEvents.js";

export default function RecipeModal({ dish, targetServings = null, contextLabel = "", showIngredients = true, onClose }) {
  const { startSession } = useCookingSession();
  const recipe = dish?.recipe || {};
  const base = getRecipeBaseServings(dish);
  const initial = targetServings ?? getInitialServings({recipe,dish});
  const [people,setPeople] = useState(initial);
  useEffect(()=>setPeople(initial),[dish?._id,initial]);
  useEffect(()=>{if(dish?._id) emitOnboardingEvent(ONBOARDING_EVENTS.RECIPE_OPENED,{dishId:String(dish._id)});},[dish?._id]);
  const ref = useDialogFocus(Boolean(dish),onClose);
  if (!dish) return null;
  const ingredients = recipe.ingredients?.length ? recipe.ingredients : (dish.ingredients||[]).map(i=>({...i,name:i.displayName||i.name||i.canonicalName}));
  const steps = parseRecipeSteps(recipe.elaboration ?? recipe.steps)||[];
  const sec = estimateTotalDuration(steps);
  const change = value => {setPeople(value);emitOnboardingEvent(ONBOARDING_EVENTS.SERVINGS_CHANGED);};
  return <div className="kitchen-modal-backdrop rc-shade" onClick={onClose}>
    <section className="rc-dialog" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Detalle de ${dish.name}`} onClick={e=>e.stopPropagation()}>
      <header className="rc-header">
        <div className="rc-title-row"><CategoryThumbnail category={dish.dishCategoryId} item={dish} /><div><h2>{dish.name}</h2><p>Elaboración del plato{contextLabel ? ` · ${contextLabel}` : ""}</p></div><button className="rc-icon" onClick={onClose} aria-label="Cerrar"><X/></button></div>
        <div className="rc-chips"><span><Basket/>{ingredients.length} ingredientes</span><span><ListOrdered/>{steps.length} pasos</span><span><Clock/>{sec>0 ? `Unos ${Math.ceil(sec/60)} min` : "Tiempo sin indicar"}</span></div>
      </header>
      <div className="rc-scroll">
        <div className="rc-people"><strong>Para {people} {people===1?"persona":"personas"}</strong><div><button className="rc-icon" disabled={people<=1} onClick={()=>change(people-1)} aria-label="Menos personas"><Minus/></button><strong>{people}</strong><button className="rc-icon" onClick={()=>change(people+1)} aria-label="Más personas"><Plus/></button></div></div>
        {showIngredients && <>
        <h3 className="rc-section"><Basket/> Ingredientes</h3>
        <ul className="rc-ingredients">{ingredients.map((ing,i)=><li key={i}><span>{ing.name}</span><strong>{displayIngredientQuantity(ing,base,people)}</strong></li>)}</ul>
        </>}
        <h3 className="rc-section"><ListOrdered/> Elaboración</h3>
        {steps.length? <ol className="rc-steps">{steps.map((step,i)=><li key={i}><span className="rc-step-number">{i+1}</span><div><strong>{step.title||`Paso ${i+1}`}</strong><p>{stepText(step,ingredients,base,people)}</p>{step.detectedTimers?.map((t,j)=><small key={j}><Clock size={14}/>{t.label} · {Math.round(t.durationSec/60*10)/10} min</small>)}</div></li>)}</ol>:<p className="kitchen-muted">Este plato todavía no tiene elaboración guardada.</p>}
      </div>
      {(steps.length>0 || recipe.ingredients?.length>0)&&<footer className="rc-footer"><ActionButton keepLayout variant="primary" type="submit" className="rc-primary" data-tour-id="recipe-cook" onClick={()=>{startSession(dish,people);emitOnboardingEvent(ONBOARDING_EVENTS.EXECUTOR_STARTED,{dishId:String(dish._id||"")});onClose?.();}}><ChefHat/>Empezar a cocinar</ActionButton></footer>}
    </section>
  </div>;
}
