import { Router } from "express";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { isIP } from "node:net";
import { BetaRequest } from "../models/BetaRequest.js";
import { KitchenUser } from "../models/KitchenUser.js";
import { escapeHtml } from "../householdInvitationEmail.js";
import { config } from "../../config.js";
import { sendEmail } from "../../services/emailService.js";
import { normalizeEmail, isValidEmail } from "../../users/utils.js";

const router = Router();
const choices = {
  household: ["Solo para mí", "En pareja", "En familia", "Piso compartido"],
  people: ["1", "2", "3", "4", "5", "6", "7", "8 o más"],
  routine: ["Improvisamos cada día", "Lo lleva una persona en la cabeza", "Papel o notas en el móvil",
    "Otra app", "Planificamos sin problema"]
};

function received(res) {
  return res.status(202).json({ ok: true });
}

const hourly = { windowMs: 3600000, standardHeaders: false, legacyHeaders: false };
const byIp = rateLimit({
  ...hourly, limit: 12,
  keyGenerator(req) {
    const forwarded = req.get("x-forwarded-for")?.split(",").at(-1).trim();
    return ipKeyGenerator(process.env.RENDER && isIP(forwarded) ? forwarded : req.ip);
  },
  message: { error: "Demasiados intentos. Vuelve a probar en una hora." }
});
const byEmail = rateLimit({
  ...hourly, limit: 3,
  keyGenerator: (_req, res) => res.locals.requestData.email,
  handler: (_req, res) => received(res)
});

function validate(req, res, next) {
  const body = req.body || {};
  if (body.website) return received(res);
  const fields = {};
  const data = {};
  for (const [field, options] of Object.entries(choices)) {
    if (!options.includes(body[field])) fields[field] = "Elige una opción válida.";
    else data[field] = body[field];
  }
  const clean = value => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
  data.name = clean(body.name);
  data.email = normalizeEmail(clean(body.email));
  data.message = clean(body.message);
  if (!data.name || data.name.length > 80) fields.name = "Escribe un nombre de hasta 80 caracteres.";
  if (data.email.length > 254 || !isValidEmail(data.email) || /[<>,;"]/.test(data.email)) {
    fields.email = "Escribe un correo electrónico válido.";
  }
  if (body.message !== undefined && (typeof body.message !== "string" || body.message.length > 280)) {
    fields.message = "Escribe un máximo de 280 caracteres.";
  }
  if (body.consent !== true) fields.consent = "Necesitamos tu consentimiento para gestionar la solicitud.";
  if (Object.keys(fields).length) return res.status(400).json({ fields });
  res.locals.requestData = data;
  next();
}

async function notify(request) {
  let action = "sent";
  try {
    const link = new URL("/admin", config.frontendUrl);
    if ((process.env.RENDER || config.nodeEnv === "production") &&
        (link.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(link.hostname))) {
      throw new Error("Invalid frontend URL");
    }
    link.searchParams.set("request", request.id);
    const rows = [
      ["Nombre", request.name], ["Correo", request.email], ["Hogar", request.household],
      ["Personas", request.people], ["Situación actual", request.routine], ["Comentario", request.message || "Sin comentario"]
    ];
    await sendEmail({
      to: process.env.BETA_REQUEST_ADMIN_EMAIL,
      subject: "Nueva solicitud de invitación a Lunchfy",
      html: `<div lang="es" style="font:16px/1.5 Arial,sans-serif;color:#263348">
        <h2>Nueva solicitud de invitación a Lunchfy</h2>
        ${rows.map(([label, value]) => `<p><strong>${label}</strong><br>${escapeHtml(value)}</p>`).join("")}
        <a href="${escapeHtml(link.href)}">Ver solicitud en administración</a></div>`
    });
  } catch {
    action = "failed";
  }
  await BetaRequest.updateOne({ _id: request._id }, {
    $set: { notification: action },
    $push: { history: { action: "notification_" + action, at: new Date() } }
  });
}

router.post("/", byIp, validate, byEmail, async (_req, res) => {
  const data = res.locals.requestData;
  try {
    const [user, existing] = await Promise.all([
      KitchenUser.exists({ email: data.email }), BetaRequest.exists({ email: data.email })
    ]);
    if (user || existing) return received(res);
    const now = new Date();
    const request = await BetaRequest.create({
      ...data, consentAt: now, consentVersion: "1.2",
      history: [{ action: "received", at: now }],
      deleteAt: new Date(now.getTime() + 180 * 86400000)
    });
    received(res);
    void notify(request).catch(() => console.error("Error al registrar el aviso de solicitud", request.id));
  } catch (error) {
    if (error.code === 11000) return received(res);
    res.status(503).json({ error: "No se pudo guardar la solicitud." });
  }
});

export default router;
