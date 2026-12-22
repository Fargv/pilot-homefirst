import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { KitchenPushSubscription } from "./models/PushSubscription.js";
import { KitchenUser } from "./models/KitchenUser.js";
import { sendPushNotification, isWebPushConfigured } from "../services/pushService.js";

const alarmSchema = new mongoose.Schema({
  _id:String, userId:mongoose.Schema.Types.ObjectId, householdId:mongoose.Schema.Types.ObjectId,
  revision:Number, deadlines:[Date], due:Date, expires:Date
});
alarmSchema.index({due:1});
alarmSchema.index({expires:1},{expireAfterSeconds:0});
export const CookingAlarm = mongoose.model("CookingAlarm", alarmSchema);

export async function scheduleTimers(userId, householdId, input, now = Date.now()) {
  const { device, revision, deadlines } = input || {};
  if (!/^[\da-f-]{36}$/i.test(String(device)) || !Number.isSafeInteger(revision) || revision <= 0 ||
      !Array.isArray(deadlines) || deadlines.length > 20 ||
      deadlines.some(t => !Number.isSafeInteger(t) || t > now + 86400000)) {
    throw Object.assign(new Error("Revisa la duración de los temporizadores."), { status: 400 });
  }
  const id = createHash("sha256").update([userId,householdId,device].join("/")).digest("hex");
  const pending = deadlines.filter(t => t > now).sort((a,b) => a-b);
  try {
    await CookingAlarm.updateOne({ _id:id, revision:{ $lt:revision } },
      { $set:{ userId, householdId, revision, deadlines:pending, due:pending[0] || null, expires:new Date(now+2*86400000) } },
      { upsert:true });
  } catch (error) {
    // An older request may arrive after pause, resume or cancellation.
    if (error.code !== 11000) throw error;
    if ((await CookingAlarm.findById(id).lean())?.revision < revision)
      return scheduleTimers(userId, householdId, input, now);
  }
}

// Remove a deadline atomically before delivery. A slow or duplicated worker cannot send it twice.
export async function claimDue(now) {
  return CookingAlarm.findOneAndUpdate({ due:{ $type:"date", $lte:now } },
    [{ $set:{ deadlines:{ $slice:["$deadlines",1,20] }, due:{ $ifNull:[{ $arrayElemAt:["$deadlines",1] },null] } } }],
    { updatePipeline:true, sort:{due:1}, returnDocument:"before" }).lean();
}
export async function dispatchTimers(now = new Date()) {
  for (let i=0;i<30;i++) {
    const job = await claimDue(now);
    if (!job) break;
    if (now-job.due > 120000) continue;
    const user = await KitchenUser.findById(job.userId).select("householdId activeHouseholdId globalRole hasLogin").lean();
    if (!user || user.hasLogin === false || String(user.globalRole === "diod" ? user.activeHouseholdId : user.householdId) !== String(job.householdId)) continue;
    const targets = await KitchenPushSubscription.find({userId:job.userId,householdId:job.householdId}).lean();
    if (!await CookingAlarm.exists({_id:job._id,revision:job.revision})) continue;
    for (const target of targets) {
      // Only established browser push endpoints. Never dispatch timers to arbitrary URLs.
      const endpoint = String(target.subscription?.endpoint || "");
      if (!/^https:\/\/(?:fcm\.googleapis\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)*notify\.windows\.com)\//i.test(endpoint)) continue;
      const result = await sendPushNotification(target.subscription, {
        title:"Lunchfy", body:"Ha terminado el temporizador de cocina.",
        data:{type:"COOK_TIMER",url:"/kitchen/semana",tag:job._id+"-"+job.due.getTime()}
      });
      if (result.expired) await KitchenPushSubscription.deleteOne({_id:target._id,endpoint});
      else if (!result.ok) console.warn("[timers] No se pudo entregar el aviso",result.statusCode);
    }
  }
}
export function startTimerWorker() {
  if (!isWebPushConfigured()) return;
  let working = false;
  const tick = async () => {
    if (working) return;
    working = true;
    try { await dispatchTimers(); }
    catch (error) { console.error("[timers] Error al procesar avisos",error.name); }
    finally { working=false; }
  };
  setInterval(tick,5000).unref();
  void tick();
}
