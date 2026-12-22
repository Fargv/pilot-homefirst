import ActionButton from "../components/ui/Button.jsx";
import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import KitchenLayout from "../Layout.jsx";
import PageHeader from "../components/PageHeader.jsx";
import WeekDatePicker from "../components/ui/WeekDatePicker.jsx";
import { useAuth } from "../auth.jsx";
import { useActiveWeek } from "../weekContext.jsx";
import { apiRequest } from "../api.js";
import { queryClient, planningQuery, membersQuery } from "../queryClient.js";
import "./SwapsPage.css";

const statuses = { pending: "Pendiente", accepted: "Aceptado", rejected: "Rechazado" };
const dateLabel = value => new Date(value).toLocaleDateString("es-ES", {
  weekday: "long", day: "numeric", month: "short", timeZone: "UTC"
});

export default function SwapsPage() {
  const { user } = useAuth();
  const { activeWeek, setActiveWeek } = useActiveWeek();
  const scope = user.activeHouseholdId || user.householdId;
  return <KitchenLayout>
    <PageHeader title="Cambios de turno" subtitle="Intercambia turnos de comida con otra persona del hogar.">
      <WeekDatePicker selectedWeek={activeWeek} onWeekChange={setActiveWeek} />
    </PageHeader>
    <Turns key={[scope, user.id, activeWeek].join("/")} week={activeWeek} user={user} scope={scope} />
  </KitchenLayout>;
}

function Turns({ week, user, scope }) {
  const [fromDate, setFrom] = useState("");
  const [toDate, setTo] = useState("");
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const swaps = useQuery({
    queryKey: ["swaps", scope, user.id],
    queryFn: ({ signal }) => apiRequest("/api/kitchen/swaps", { signal }),
    staleTime: 0, refetchOnWindowFocus: true
  });
  const plan = useQuery({ ...planningQuery(week, user), staleTime: 0, refetchOnWindowFocus: true });
  const members = useQuery({ ...membersQuery(user), staleTime: 0 });
  const queries = [swaps, plan, members];
  const failed = queries.find(q => q.isError);
  if (failed) return <div role="alert" className="kitchen-alert error">
    {failed.error.message} <ActionButton keepLayout variant="secondary" type="submit" className="kitchen-button secondary" onClick={() => failed.refetch()}>Reintentar</ActionButton>
  </div>;
  if (queries.some(q => q.isPending)) return <p role="status">Cargando turnos…</p>;

  const users = new Map(members.data.users.map(u => [u.id, u]));
  const name = id => id === user.id ? "Tú" : users.get(id)?.displayName || "Antiguo miembro";
  const turns = (plan.data.plan?.days || []).filter(day => {
    const u = users.get(day.cookUserId);
    return day.mealType !== "dinner" && u?.active && u.canCook && u.hasLogin && !u.isPlaceholder && u.type !== "placeholder";
  }).sort((a,b) => a.date.localeCompare(b.date));
  const mine = turns.filter(d => d.cookUserId === user.id);
  const others = turns.filter(d => d.cookUserId !== user.id);
  const target = others.find(d => d.date === toDate);
  const ready = target && mine.some(d => d.date === fromDate);
  const manager = ["owner", "admin"].includes(user.role) || user.globalRole === "diod";
  const list = swaps.data.swaps.filter(s => s.weekStart.slice(0, 10) === week);

  async function send(path, body, message) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest("/api/kitchen/swaps" + path, { method: "POST", body: JSON.stringify(body) });
      setNotice({ message });
      setFrom("");
      setTo("");
    } catch (error) {
      setNotice({ error: true, message: error.message });
    } finally {
      await Promise.all(["swaps", "planning"].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      lock.current = false;
      setBusy(false);
    }
  }

  return <div className="turns" aria-busy={busy}>
    {notice && <div role={notice.error ? "alert" : "status"} className={notice.error ? "kitchen-alert error" : "kitchen-alert success"}>{notice.message}</div>}
    <section className="kitchen-card">
      <h2>Proponer un cambio</h2>
      {!mine.length || !others.length ? <>
        <p>{!mine.length ? "No tienes turnos de comida asignados esta semana." : "Falta un turno de otra persona con cuenta en el hogar."}</p>
        <Link to="/kitchen/semana">Ver planificación</Link>
      </> : <form onSubmit={event => {
        event.preventDefault();
        if (ready) send("", { weekStart: week, toUserId: target.cookUserId, fromDate: fromDate.slice(0,10), toDate: toDate.slice(0,10) }, "Solicitud enviada.");
      }}>
        <label>Mi turno
          <select required disabled={busy} className="kitchen-select" value={fromDate} onChange={e => setFrom(e.target.value)}>
            <option value="">Elige tu día</option>
            {mine.map(d => <option key={d.date} value={d.date}>{dateLabel(d.date)}</option>)}
          </select>
        </label>
        <label>Turno que quiero
          <select required disabled={busy} className="kitchen-select" value={toDate} onChange={e => setTo(e.target.value)}>
            <option value="">Elige un turno</option>
            {others.map(d => <option key={d.date} value={d.date}>{dateLabel(d.date)} · {name(d.cookUserId)}</option>)}
          </select>
        </label>
        <ActionButton keepLayout variant="primary" type="submit" className="kitchen-button" disabled={!ready || busy}>Enviar solicitud</ActionButton>
      </form>}
    </section>
    <section className="kitchen-card">
      <h2>Solicitudes de la semana</h2>
      {!list.length && <p className="kitchen-muted">Aún no hay solicitudes esta semana.</p>}
      {list.map(s => <article key={s._id}>
        <strong>{statuses[s.status]}</strong>
        <p>{name(s.fromUserId)} · {dateLabel(s.fromDate)}<br/>{name(s.toUserId)} · {dateLabel(s.toDate)}</p>
        {s.status === "pending" && (manager || user.id === s.toUserId) && <div className="kitchen-actions">
          <ActionButton keepLayout variant="primary" type="submit" className="kitchen-button" disabled={busy} onClick={() => send("/" + s._id + "/accept", {}, "Turnos actualizados en la planificación.")}>Aceptar</ActionButton>
          <ActionButton keepLayout variant="secondary" type="submit" className="kitchen-button secondary" disabled={busy} onClick={() => send("/" + s._id + "/reject", {}, "Solicitud rechazada.")}>Rechazar</ActionButton>
        </div>}
      </article>)}
    </section>
  </div>;
}
