"use client";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import api from "../../../lib/api";
import AppShell from "../../_components/AppShell";
import { Card, Chip, errText, fmtDT, hm, MODE_LABEL, SOURCE_LABEL, tripCode } from "../../dashboard/ui";

const RoutesMap = dynamic(() => import("../../_components/RoutesMap"), { ssr: false, loading: () => <p className="p-6 text-slate-500">Loading map...</p> });
const Row = ({ k, children }) => <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{children}</dd></div>;
const Stat = ({ k, children }) => <div><p className="text-xs text-slate-500">{k}</p><p className="font-semibold">{children}</p></div>;

function Content({ me }) {
  const { id } = useParams();
  const canDispatch = ["administrator", "fleet_manager", "dispatcher"].includes(me.role);
  const [d, setD] = useState(null);
  const [advice, setAdvice] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDone, setConfirmDone] = useState(false);
  const load = useCallback(() => api.get(`/trips/${id}`).then((r) => setD(r.data)).catch((e) => setError(errText(e))), [id]);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);

  const checkTraffic = async () => { setError(""); try { setAdvice((await api.get(`/trips/${id}/route-advice`)).data); } catch (e) { setError(errText(e)); } };
  const reroute = async () => {
    try {
      await api.post(`/trips/${id}/recalculate`, { route_mode: advice.best_mode, reason: "Traffic: faster alternative accepted" });
      setAdvice(null); setNotice("Route updated and ETA recalculated."); load();
    } catch (e) { setError(errText(e)); }
  };

  const markDelivered = async () => {
    if (!confirmDone) { setConfirmDone(true); return; }
    setConfirmDone(false); setError("");
    try { await api.post(`/trips/${id}/complete`); setNotice("Trip marked delivered."); load(); } catch (e) { setError(errText(e)); }
  };

  if (!d) return <p className="text-slate-500">{error || "Loading..."}</p>;
  const here = d.status === "In Progress" && d.current.lat != null ? [d.current.lat, d.current.lng] : null;
  const alt = advice?.options.find((o) => o.mode === advice.best_mode);
  const delayed = d.shipments.some((s) => s.status === "Delayed");
  const running = d.status === "In Progress";
  const routes = [{ mode: d.route_mode, points: d.points }, ...(advice && alt ? [{ mode: alt.mode === d.route_mode ? "fastest" : alt.mode, points: alt.points }] : [])];

  return (
    <div className="space-y-5">
      <a href="/trips" className="text-sm text-blue-700 hover:underline">Back to trips</a>
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-bold">{tripCode(d.id)}: {d.origin} to {d.destination}</h2><Chip s={d.status} />
        {canDispatch && d.status === "In Progress" && (
          <span className="ml-auto flex gap-2">
            <button onClick={markDelivered} className="rounded-lg border border-green-600 px-4 py-1.5 text-sm font-semibold text-green-700 hover:bg-green-50">{confirmDone ? "Confirm: delivered" : "Mark delivered"}</button>
            {confirmDone && <button onClick={() => setConfirmDone(false)} className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm">Not yet</button>}
          </span>
        )}
      </div>

      <Card title="ETA and delivery progress">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat k="Current location">{running ? d.current.place || "-" : d.status === "Completed" ? d.destination : "Not started"}</Stat>
          <Stat k="Distance remaining">{running ? `${d.remaining_km} km` : d.status === "Completed" ? "0 km" : `${d.distance_km} km`}</Stat>
          <Stat k="Estimated arrival">{["In Progress", "Completed"].includes(d.status) ? fmtDT(d.eta) : "-"}</Stat>
          <Stat k="Planned route">{d.distance_km} km | {hm(d.duration_min)}</Stat>
          <div className="sm:col-span-2"><p className="text-xs text-slate-500">Current progress</p>
            <div className="mt-1 flex items-center gap-3"><div className="h-2.5 flex-1 rounded bg-slate-200"><div className="h-2.5 rounded bg-blue-500 transition-all" style={{ width: `${Math.round(d.progress * 100)}%` }} /></div><b>{Math.round(d.progress * 100)}%</b></div></div>
          <Stat k="Actual departure">{fmtDT(d.started_at)}</Stat>
          <Stat k="Expected delivery">{fmtDT(d.original_eta)}</Stat>
        </div>
        <p className="mt-4 text-sm">Delay status: <span className={`rounded-full border px-3 py-0.5 font-semibold ${delayed ? "border-red-500 bg-red-50 text-red-700" : "border-green-600 bg-green-50 text-green-700"}`}>{delayed ? "Delayed" : "On Time"}</span></p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Route on the map"><RoutesMap routes={routes} selected={d.route_mode} here={here} height="h-[340px]" /></Card>
        <Card title="Traffic and rerouting">
          {!running && <p className="text-sm text-slate-500">Traffic checks are available while the trip is on the road.</p>}
          {running && !advice && (
            <>
              <p className="mb-3 text-sm text-slate-600">Compare the rest of this route with alternatives under today&apos;s traffic. Traffic is estimated from the time of day, not live data.</p>
              {canDispatch ? <button onClick={checkTraffic} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Check traffic</button> : <p className="text-sm text-slate-500">Dispatchers can run this check.</p>}
            </>
          )}
          {advice && (
            <div className="space-y-3 text-sm">
              <div className={`rounded-lg px-3 py-2 ${advice.recommend ? "border-l-4 border-amber-400 bg-amber-50" : "bg-slate-50"}`}>
                {advice.recommend ? <><b>Alternative route: save {advice.saving_min} mins.</b> {MODE_LABEL[advice.best_mode]} is better under current traffic.</> : <>The current route is still about as good as the alternatives. No change needed.</>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Current route</p><p className="font-semibold">{hm(advice.current.duration_min)} left</p><p className="text-slate-600">{advice.current.distance_km} km</p></div>
                <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Alternative ({MODE_LABEL[advice.best_mode]})</p><p className="font-semibold">{hm(alt.duration_min)}</p><p className="text-slate-600">{alt.distance_km} km</p></div>
              </div>
              <div className="flex gap-2">
                {advice.recommend && <button onClick={reroute} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">Reroute</button>}
                <button onClick={() => setAdvice(null)} className="rounded-lg border border-slate-300 px-4 py-2">{advice.recommend ? "Keep current route" : "Close"}</button>
              </div>
              <p className="text-xs text-slate-500">{advice.rule}</p>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Trip">
          <dl>
            <Row k="Vehicle and driver">{d.vehicle}, {d.driver}</Row>
            <Row k="Tracking">{SOURCE_LABEL[d.tracking_mode]}</Row>
            <Row k="Scheduled departure">{fmtDT(d.scheduled_start)}</Row>
            <Row k="Completed">{fmtDT(d.completed_at)}</Row>
            <Row k="Route mode">{MODE_LABEL[d.route_mode]}</Row>
            <Row k="Path">{d.path.join(" > ")}</Row>
            {d.fuel_l != null && <Row k="Fuel estimate">{d.fuel_l} L</Row>}
            {d.traffic_delay_min != null && <Row k="Traffic delay">{d.traffic_delay_min} min</Row>}
          </dl>
        </Card>
        <Card title={`Shipments on this trip (${d.shipments.length})`}>
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500"><tr>{["Code", "Cargo", "Weight", "Status"].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {d.shipments.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="px-2 py-2 font-medium"><a href={`/shipments/${s.id}`} className="text-blue-700 hover:underline">{s.tracking_code}</a></td>
                  <td className="px-2 py-2">{s.cargo}</td><td className="px-2 py-2">{s.weight_kg.toLocaleString()} kg</td><td className="px-2 py-2"><Chip s={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title="Route changes">
        <ol className="space-y-3 border-l-2 border-slate-200 pl-4 text-sm">
          {d.route_changes.map((c, i) => (
            <li key={i}><b>{c.reason}</b> <span className="text-slate-500">{fmtDT(c.changed_at)}</span><br />
              {c.from_route && <>From {c.from_route}<br /></>}To {c.to_route} ({MODE_LABEL[c.to_mode]}, {c.distance_km} km, about {hm(c.duration_min)})</li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

export default function TripDetails() {
  return <AppShell active="trips" title="Trip details" subtitle="ETA, route, shipments and every route change.">{(me) => <Content me={me} />}</AppShell>;
}
