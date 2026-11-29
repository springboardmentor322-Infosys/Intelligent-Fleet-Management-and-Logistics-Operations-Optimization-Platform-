"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AnalyticsFilters, { EMPTY_FILTERS } from "../_components/AnalyticsFilters";
import AppShell from "../_components/AppShell";
import { errText } from "../dashboard/ui";

const PerformanceCharts = dynamic(() => import("../_components/PerformanceCharts"), { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-2xl bg-slate-200" aria-busy="true" /> });
const Card2 = ({ k, v, tone }) => <div className={`rounded-2xl border p-4 shadow-sm ${tone}`}><p className="text-sm text-slate-600">{k}</p><p className="text-4xl font-extrabold">{v}</p></div>;

function Content() {
  const [f, setF] = useState(EMPTY_FILTERS);
  const [d, setD] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(null);
  const load = useCallback(() => api.get("/analytics/operations", { params: { from: f.from || undefined, to: f.to || undefined, vehicle_id: f.vehicle_id || undefined, driver_id: f.driver_id || undefined, trip_status: f.trip_status || undefined } })
    .then((r) => { setD(r.data); setUpdated(new Date()); setError(""); }).catch((e) => setError(errText(e))), [f]);
  useEffect(() => { Promise.all([api.get("/vehicles"), api.get("/drivers")]).then(([v, dr]) => { setVehicles(v.data); setDrivers(dr.data); }).catch(() => {}); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 15000); return () => clearInterval(i); }, [load]);

  return (
    <div className="space-y-5">
      <AnalyticsFilters f={f} setF={setF} vehicles={vehicles} drivers={drivers} />
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {d && (
        <>
          <p className="flex items-center gap-2 text-sm text-slate-500"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-green-500" />Live data{updated ? `, updated ${updated.toLocaleTimeString()}` : ""}</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card2 k="Total vehicles" v={d.fleet.total} tone="border-blue-200 bg-blue-50" /><Card2 k="Active vehicles" v={d.fleet.active} tone="border-green-200 bg-green-50" />
            <Card2 k="Available vehicles" v={d.fleet.available} tone="border-teal-200 bg-teal-50" /><Card2 k="Under maintenance" v={d.fleet.maintenance} tone="border-amber-200 bg-amber-50" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card2 k="Registered drivers" v={d.drivers_summary.total} tone="border-blue-200 bg-blue-50" /><Card2 k="Available drivers" v={d.drivers_summary.available} tone="border-green-200 bg-green-50" />
            <Card2 k="Drivers on trips" v={d.drivers_summary.on_trip} tone="border-purple-200 bg-purple-50" /><Card2 k="Drivers off duty" v={d.drivers_summary.off_duty} tone="border-slate-200 bg-slate-50" />
          </div>
          <PerformanceCharts d={d} />
        </>
      )}
      {!d && !error && <div className="h-64 animate-pulse rounded-2xl bg-slate-200" aria-busy="true" />}
    </div>
  );
}

export default function FleetPerformance() {
  return <AppShell active="fleet-performance" title="Fleet performance" subtitle="Vehicle utilisation, driver performance, trips, maintenance and distance.">{() => <Content />}</AppShell>;
}
