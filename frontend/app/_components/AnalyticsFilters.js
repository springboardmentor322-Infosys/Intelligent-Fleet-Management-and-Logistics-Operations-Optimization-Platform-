"use client";
import { field } from "../dashboard/ui";

// Date range, vehicle, driver and trip status. Used by the analytics and fleet performance pages.
export default function AnalyticsFilters({ f, setF, vehicles, drivers }) {
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const active = Object.values(f).some(Boolean);
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <label className="text-sm font-medium">From<input type="date" className={field} value={f.from} onChange={set("from")} /></label>
      <label className="text-sm font-medium">To<input type="date" className={field} value={f.to} onChange={set("to")} /></label>
      <label className="text-sm font-medium">Vehicle<select className={field} value={f.vehicle_id} onChange={set("vehicle_id")}><option value="">All vehicles</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}</select></label>
      <label className="text-sm font-medium">Driver<select className={field} value={f.driver_id} onChange={set("driver_id")}><option value="">All drivers</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select></label>
      <label className="text-sm font-medium">Trip status<select className={field} value={f.trip_status} onChange={set("trip_status")}><option value="">All</option>{["Completed", "In Progress", "Scheduled", "Cancelled", "Delayed"].map((s) => <option key={s}>{s}</option>)}</select></label>
      {active && <button onClick={() => setF({ from: "", to: "", vehicle_id: "", driver_id: "", trip_status: "" })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">Clear filters</button>}
    </div>
  );
}
export const EMPTY_FILTERS = { from: "", to: "", vehicle_id: "", driver_id: "", trip_status: "" };
