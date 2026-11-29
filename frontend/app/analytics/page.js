"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AnalyticsFilters, { EMPTY_FILTERS } from "../_components/AnalyticsFilters";
import AppShell from "../_components/AppShell";
import { Card, errText, fmtDT, inr } from "../dashboard/ui";

const Stat = ({ k, v, tone = "" }) => <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{k}</p><p className={`text-3xl font-extrabold ${tone}`}>{v}</p></div>;
const Insight = ({ title, rows, empty, render }) => (
  <Card title={title}>{rows.length === 0 ? <p className="text-sm text-green-700">{empty}</p> : <ul className="space-y-2 text-sm">{rows.map((r, i) => <li key={i} className="rounded-lg bg-amber-50 px-3 py-2">{render(r)}</li>)}</ul>}</Card>
);

function Content() {
  const [f, setF] = useState(EMPTY_FILTERS);
  const [d, setD] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [snap, setSnap] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api.get("/analytics/operations", { params: { from: f.from || undefined, to: f.to || undefined, vehicle_id: f.vehicle_id || undefined, driver_id: f.driver_id || undefined, trip_status: f.trip_status || undefined } })
    .then((r) => { setD(r.data); setError(""); }).catch((e) => setError(errText(e))), [f]);
  useEffect(() => { Promise.all([api.get("/vehicles"), api.get("/drivers"), api.get("/analytics/snapshots/latest")]).then(([v, dr, s]) => { setVehicles(v.data); setDrivers(dr.data); setSnap(s.data); }).catch(() => {}); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 20000); return () => clearInterval(i); }, [load]);

  return (
    <div className="space-y-5">
      <AnalyticsFilters f={f} setF={setF} vehicles={vehicles} drivers={drivers} />
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!d && !error && <div className="h-48 animate-pulse rounded-2xl bg-slate-200" aria-busy="true" />}
      {d && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat k="Fleet utilisation" v={`${d.fleet.utilisation_pct}%`} tone="text-blue-700" />
            <Stat k="Completed trips" v={d.trip_performance.completed} tone="text-green-700" />
            <Stat k="On-time deliveries" v={d.delivery_performance.on_time_pct == null ? "n/a" : `${d.delivery_performance.on_time_pct}%`} tone="text-green-700" />
            <Stat k="Distance travelled" v={`${d.total_distance_km.toLocaleString()} km`} />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="Fleet utilisation">
              <div className="mb-2 h-3 rounded bg-slate-200"><div className="h-3 rounded bg-blue-600 transition-all duration-700" style={{ width: `${d.fleet.utilisation_pct}%` }} /></div>
              <p className="text-sm text-slate-600">{d.fleet.active} of {d.fleet.total - d.fleet.maintenance} operational vehicles are in use. {d.fleet.available} available, {d.fleet.maintenance} under maintenance.</p>
            </Card>
            <Card title="Trip performance">
              <dl className="grid grid-cols-2 gap-2 text-sm">{[["Completed", d.trip_performance.completed], ["Ongoing", d.trip_performance.ongoing], ["Scheduled", d.trip_performance.scheduled], ["Delayed", d.trip_performance.delayed], ["Cancelled", d.trip_performance.cancelled], ["Total", d.trip_performance.total]].map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">{k}</dt><dd className="text-xl font-bold">{v}</dd></div>)}</dl>
            </Card>
            <Card title="Delivery performance">
              <dl className="grid grid-cols-2 gap-2 text-sm">{[["Successful", d.delivery_performance.successful], ["Delayed", d.delivery_performance.delayed], ["On time", d.delivery_performance.on_time], ["On-time rate", d.delivery_performance.on_time_pct == null ? "n/a" : `${d.delivery_performance.on_time_pct}%`]].map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">{k}</dt><dd className="text-xl font-bold">{v}</dd></div>)}</dl>
              <p className="mt-2 text-xs text-slate-500">On time means within 10 minutes of the original ETA.</p>
            </Card>
          </div>

          <Card title="Driver performance">
            <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-slate-500"><tr>{["Driver", "Completed trips", "Deliveries", "Delayed deliveries", "Distance"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{d.driver_performance.map((p) => <tr key={p.driver_id} className="border-t border-slate-100"><td className="px-3 py-2 font-medium">{p.driver}</td><td className="px-3 py-2">{p.completed_trips}</td><td className="px-3 py-2">{p.deliveries}</td><td className="px-3 py-2">{p.delayed_deliveries}</td><td className="px-3 py-2">{p.distance_km.toLocaleString()} km</td></tr>)}</tbody>
            </table>{d.driver_performance.length === 0 && <p className="py-6 text-center text-slate-500">No trips for these filters.</p>}</div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="Maintenance">
              <dl className="space-y-1.5 text-sm">{[["Completed", d.maintenance.completed], ["Pending", d.maintenance.pending], ["Overdue", d.maintenance.overdue], ["Expense (completed)", inr(d.maintenance.expense)], ["Estimated pending cost", inr(d.maintenance.pending_estimate)]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-slate-100 py-1"><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
            </Card>
            <Card title="Fuel">
              <dl className="space-y-1.5 text-sm">{[["Fuel records", d.fuel.totals.records], ["Total expense", inr(d.fuel.totals.cost)], ["Average efficiency", d.fuel.totals.avg_efficiency != null ? `${d.fuel.totals.avg_efficiency} km/unit` : "n/a"]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-slate-100 py-1"><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
              {d.fuel.top_vehicles.length > 0 && <p className="mt-2 text-xs text-slate-500">Highest spend: {d.fuel.top_vehicles.map((v) => `${v.vehicle} (${inr(v.cost)})`).join(", ")}</p>}
            </Card>
            <Card title="Distance by vehicle">
              <ul className="space-y-1.5 text-sm">{d.vehicle_distance.slice(0, 6).map((v) => <li key={v.vehicle} className="flex justify-between"><span>{v.vehicle}</span><b>{v.distance_km.toLocaleString()} km</b></li>)}</ul>
              {d.vehicle_distance.length === 0 && <p className="text-sm text-slate-500">No completed trips yet.</p>}
            </Card>
          </div>

          <h2 className="pt-2 text-lg font-bold">Operational insights</h2>
          <div className="grid gap-5 lg:grid-cols-3">
            <Insight title="Vehicles needing frequent maintenance" rows={d.insights.frequent_maintenance} empty="No vehicle has had 3 or more services in the last 90 days." render={(r) => <><b>{r.vehicle}</b>: {r.count} services in 90 days</>} />
            <Insight title="Drivers with repeated delays" rows={d.insights.repeat_delays} empty="No driver has repeated delivery delays." render={(r) => <><b>{r.driver}</b>: {r.delayed} delayed deliveries</>} />
            <Insight title="Routes with poor performance" rows={d.insights.poor_routes} empty="No route is delayed on half or more of its trips." render={(r) => <><b>{r.route}</b>: {r.delayed} of {r.trips} trips delayed ({r.delay_rate}%)</>} />
          </div>
          <p className="text-xs text-slate-500">{snap?.created_at ? `The background job last saved an analytics snapshot on ${fmtDT(snap.created_at)}.` : "The background analytics job has not run yet."}</p>
        </>
      )}
    </div>
  );
}

export default function Analytics() {
  return <AppShell active="analytics" title="Operational analytics" subtitle="Fleet utilisation, trips, deliveries, drivers, maintenance and fuel.">{() => <Content />}</AppShell>;
}
