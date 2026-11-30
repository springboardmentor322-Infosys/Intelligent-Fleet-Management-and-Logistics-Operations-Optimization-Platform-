"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, Chip, Dialog, errText, field, fmtDT, hm, MODE_LABEL, tripCode } from "../dashboard/ui";

function Content({ me }) {
  const canDispatch = ["administrator", "fleet_manager", "dispatcher"].includes(me.role);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(null);
  const [rr, setRr] = useState(null); // { trip, advice, mode }
  const load = useCallback(() => api.get("/trips", { params: { status: status || undefined } }).then((r) => setRows(r.data)).catch(() => {}), [status]);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);
  const complete = async (id) => {
    setError("");
    try { await api.post(`/trips/${id}/complete`); setNotice("Trip marked delivered."); load(); } catch (e) { setError(errText(e)); }
    setDone(null);
  };
  const act = async (id, action) => { setError(""); try { await api.post(`/trips/${id}/${action}`); load(); } catch (e) { setError(errText(e)); } };
  const openReroute = async (t) => {
    setError("");
    try { const { data } = await api.get(`/trips/${t.id}/route-advice`); setRr({ trip: t, advice: data, mode: data.recommend ? data.best_mode : t.route_mode }); }
    catch (e) { setError(errText(e)); }
  };
  const confirmReroute = async () => {
    try {
      await api.post(`/trips/${rr.trip.id}/recalculate`, { route_mode: rr.mode, reason: rr.advice.recommend && rr.mode === rr.advice.best_mode ? "Traffic: faster alternative accepted" : "Re-routed by dispatcher" });
      setNotice(`Route updated for ${rr.trip.tracking_code}.`); setRr(null); load();
    } catch (e) { setError(errText(e)); setRr(null); }
  };
  const a = rr?.advice;

  return (
    <Card title="Trip schedule">
      {canDispatch && <a href="/trips/new" className="mb-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Schedule trip</a>}
      {notice && <p role="status" className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      <label className="mb-4 block max-w-48 text-sm font-medium">Status
        <select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>{["Scheduled", "In Progress", "Completed", "Cancelled"].map((s) => <option key={s}>{s}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="text-slate-500"><tr>{["Trip", "Route", "Vehicle and driver", "Mode", "Distance", "Planned", "Starts", "ETA", "Status", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-medium"><a href={`/trips/${t.id}`} className="text-blue-700 hover:underline">{tripCode(t.id)}</a><span className="block text-xs font-normal text-slate-500">{t.tracking_code}</span></td>
                <td className="px-3 py-2">{t.path.join(" > ")}{t.road_source === "openrouteservice" && <span className="block text-xs text-slate-500">real road geometry</span>}</td>
                <td className="px-3 py-2">{t.vehicle}<br /><span className="text-xs text-slate-500">{t.driver}</span></td>
                <td className="px-3 py-2">{MODE_LABEL[t.route_mode]}{t.tracking_mode !== "simulated" && <span className="block text-xs text-slate-500">{t.tracking_mode === "gps" ? "phone GPS" : "GPS tracker"}</span>}</td>
                <td className="px-3 py-2">{t.distance_km} km</td>
                <td className="px-3 py-2">{hm(t.duration_min)}</td>
                <td className="px-3 py-2">{fmtDT(t.scheduled_start)}</td>
                <td className="px-3 py-2">{t.status === "In Progress" || t.status === "Completed" ? fmtDT(t.eta) : "-"}</td>
                <td className="px-3 py-2"><Chip s={t.status} />{t.status === "In Progress" && <span className="ml-2 text-xs">{Math.round(t.progress * 100)}%</span>}</td>
                <td className="space-x-2 whitespace-nowrap px-3 py-2">
                  {canDispatch && t.status === "Scheduled" && <button onClick={() => act(t.id, "start")} className="rounded border border-blue-400 px-2 py-1 text-blue-700 hover:bg-blue-50">Start now</button>}
                  {canDispatch && t.status === "In Progress" && <button onClick={() => openReroute(t)} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Check traffic</button>}
                  {canDispatch && t.status === "In Progress" && <button onClick={() => (done === t.id ? complete(t.id) : setDone(t.id))} className="rounded border border-green-600 px-2 py-1 text-green-700 hover:bg-green-50">{done === t.id ? "Confirm delivered" : "Mark delivered"}</button>}
                  {canDispatch && (t.status === "Scheduled" || t.status === "In Progress") && <button onClick={() => act(t.id, "cancel")} className="rounded border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50">Cancel</button>}
                  {t.status === "Cancelled" && <a href="/shipments" className="text-blue-600 hover:underline">Schedule a new trip</a>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-8 text-center text-slate-500">No trips yet. Schedule one from the Shipments page.</p>}
      </div>

      {rr && (
        <Dialog wide title={`Traffic check for ${rr.trip.tracking_code}`} onClose={() => setRr(null)}>
          <div className={`mb-3 rounded-lg px-3 py-2 text-sm ${a.recommend ? "border-l-4 border-amber-400 bg-amber-50" : "bg-slate-50"}`}>
            {a.recommend
              ? <><b>Recommended:</b> {MODE_LABEL[a.best_mode]} would save about {a.saving_min} min on the {hm(a.current.duration_min)} left on the current route.</>
              : <>The current route is still about as good as the alternatives ({hm(a.current.duration_min)} left). No change needed.</>}
            <span className="block text-xs text-slate-500">{a.rule}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {a.options.map((o) => (
              <button key={o.mode} onClick={() => setRr({ ...rr, mode: o.mode })} aria-pressed={rr.mode === o.mode}
                className={`rounded-lg border p-3 text-left text-sm ${rr.mode === o.mode ? "border-blue-600 ring-2 ring-blue-200" : "border-slate-300 hover:bg-slate-50"}`}>
                <b>{MODE_LABEL[o.mode]}</b>{o.mode === a.best_mode && a.recommend && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs">Recommended</span>}
                <span className="block text-slate-600">{o.distance_km} km - {hm(o.duration_min)} - {o.fuel_l} L fuel</span>
                <span className="block text-xs text-slate-500">{o.path.join(" > ")}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">Applying a route recalculates the ETA, records the change in the trip&apos;s route history, and restarts the progress bar at 0% on the new route.</p>
          <div className="mt-3 flex justify-end gap-2">
            <button onClick={() => setRr(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Keep current route</button>
            <button onClick={confirmReroute} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Apply selected route</button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

export default function Trips() {
  return <AppShell active="trips" title="Trips" subtitle="Scheduled and running trips. Simulated trips start automatically at their start time.">{(me) => <Content me={me} />}</AppShell>;
}
