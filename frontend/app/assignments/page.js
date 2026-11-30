"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, errText, field, fmtDate, MODE_LABEL } from "../dashboard/ui";

const CHIP = { Available: "bg-green-100 text-green-700", "On Trip": "bg-blue-100 text-blue-700", Assigned: "bg-purple-100 text-purple-700", Scheduled: "bg-purple-100 text-purple-700", Completed: "bg-sky-100 text-sky-700",
  Cancelled: "bg-slate-200 text-slate-600", Replaced: "bg-slate-200 text-slate-600", "Off Duty": "bg-slate-200 text-slate-600", Deactivated: "bg-slate-800 text-white", Maintenance: "bg-amber-100 text-amber-800" };
const Pill = ({ s }) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${CHIP[s] || ""}`}>{s}</span>;
const todayIso = () => new Date().toISOString().slice(0, 10);
const NEW = { shipment_id: "", driver_id: "", vehicle_id: "", route_mode: "fastest", tracking: "simulated", start: "" };

function Content() {
  const [d, setD] = useState(null);
  const [mode, setMode] = useState(null); // "shipment" or "trip"; chosen automatically until the person picks one
  const [nf, setNf] = useState(NEW);
  const [f, setF] = useState({ trip_id: "", driver_id: "", vehicle_id: "", assigned_on: todayIso() });
  const [showHist, setShowHist] = useState(false);
  const [qd, setQd] = useState("");
  const [qv, setQv] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => api.get("/assignments/overview").then((r) => setD(r.data)).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 8000); return () => clearInterval(i); }, [load]);
  if (!d) return <p className="text-slate-500">{error || "Loading..."}</p>;

  const m = mode || (d.unassigned_shipments.length > 0 ? "shipment" : "trip");
  const c = d.counts;

  // ---- assign a driver and vehicle to an unassigned shipment (this creates the trip) ----
  const sh = d.unassigned_shipments.find((x) => String(x.id) === nf.shipment_id);
  const newDrivers = d.drivers.filter((x) => x.status === "Available");
  const newVehicles = d.vehicles.filter((x) => x.status === "Available" && (!sh || x.capacity_kg >= sh.weight_kg));
  const chosenVehicle = d.vehicles.find((x) => String(x.id) === nf.vehicle_id);
  const pickNewVehicle = (id) => { const v = d.vehicles.find((x) => String(x.id) === id); setNf({ ...nf, vehicle_id: id, tracking: v?.has_tracker ? "device" : nf.tracking === "device" ? "simulated" : nf.tracking }); };
  const create = async () => {
    setError(""); setNotice("");
    try {
      const { data } = await api.post("/trips", { shipment_ids: [Number(nf.shipment_id)], vehicle_id: Number(nf.vehicle_id), driver_id: Number(nf.driver_id), route_mode: nf.route_mode,
        tracking_mode: nf.tracking, scheduled_start: nf.start ? new Date(nf.start).toISOString() : undefined });
      setNotice(`${data.trip_code} created: ${data.driver} with ${data.vehicle}.${nf.start ? "" : " With no departure time, a simulated trip starts straight away."}`);
      setNf(NEW); load();
    } catch (e) { setError(errText(e)); }
  };

  // ---- change the driver or vehicle on a trip that is scheduled but has not started ----
  const trip = d.scheduled_trips.find((t) => String(t.id) === f.trip_id);
  const drivers = d.drivers.filter((x) => x.status === "Available" || (trip && x.id === trip.driver_id));
  const vehicles = d.vehicles.filter((x) => (x.status === "Available" || (trip && x.id === trip.vehicle_id)) && (!trip || x.capacity_kg >= trip.weight_kg));
  const pickTrip = (id) => { const t = d.scheduled_trips.find((x) => String(x.id) === id); setF({ ...f, trip_id: id, driver_id: t ? String(t.driver_id) : "", vehicle_id: t ? String(t.vehicle_id) : "" }); };
  const reset = () => { setF({ trip_id: "", driver_id: "", vehicle_id: "", assigned_on: todayIso() }); setNf(NEW); setError(""); };
  const assign = async () => {
    setError(""); setNotice("");
    try {
      const { data } = await api.post("/assignments", { trip_id: Number(f.trip_id), driver_id: Number(f.driver_id), vehicle_id: Number(f.vehicle_id), assigned_on: f.assigned_on || undefined });
      setNotice(`${data.driver} and ${data.vehicle} assigned to the trip.`); reset(); load();
    } catch (e) { setError(errText(e)); }
  };

  const tiles = [["Total drivers", c.total_drivers, "border-blue-200 bg-blue-50"], ["Available drivers", c.available_drivers, "border-green-200 bg-green-50"], ["Available vehicles", c.available_vehicles, "border-amber-200 bg-amber-50"], ["Active assignments", c.active_assignments, "border-red-200 bg-red-50"]];
  const dl = d.drivers.filter((x) => `${x.name} ${x.code} ${x.license}`.toLowerCase().includes(qd.toLowerCase()));
  const vl = d.vehicles.filter((x) => `${x.registration_number} ${x.type}`.toLowerCase().includes(qv.toLowerCase()));

  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{tiles.map(([k, v, tone]) => <div key={k} className={`rounded-2xl border p-4 shadow-sm ${tone}`}><p className="text-sm text-slate-600">{k}</p><p className="text-4xl font-extrabold">{v}</p></div>)}</div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Card title="Assign driver">
            <div className="mb-4 grid grid-cols-2 gap-2 text-sm" role="radiogroup" aria-label="What to assign">
              {[["shipment", `Unassigned shipments (${d.unassigned_shipments.length})`], ["trip", `Scheduled trips (${d.scheduled_trips.length})`]].map(([k, label]) => (
                <button key={k} role="radio" aria-checked={m === k} onClick={() => { setMode(k); setError(""); }} className={`rounded-lg border px-3 py-2 text-left ${m === k ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-slate-300 hover:bg-slate-50"}`}>{label}</button>
              ))}
            </div>

            {m === "shipment" ? (
              <div className="space-y-3">
                <label className="block text-sm font-medium">Shipment <span className="text-red-600">*</span>
                  <select className={field} value={nf.shipment_id} onChange={(e) => setNf({ ...nf, shipment_id: e.target.value, vehicle_id: "" })}>
                    <option value="">Select a shipment waiting for a driver</option>{d.unassigned_shipments.map((x) => <option key={x.id} value={x.id}>{x.code}: {x.origin} to {x.destination} ({x.weight_kg.toLocaleString()} kg)</option>)}
                  </select>
                </label>
                {d.unassigned_shipments.length === 0 && <p className="text-sm text-slate-500">Every shipment already has a trip. Create a shipment on the Shipments page first.</p>}
                <label className="block text-sm font-medium">Driver <span className="text-red-600">*</span>
                  <select className={field} value={nf.driver_id} onChange={(e) => setNf({ ...nf, driver_id: e.target.value })} disabled={!sh}><option value="">Select an available driver</option>{newDrivers.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name} ({x.status})</option>)}</select>
                </label>
                <label className="block text-sm font-medium">Vehicle <span className="text-red-600">*</span>
                  <select className={field} value={nf.vehicle_id} onChange={(e) => pickNewVehicle(e.target.value)} disabled={!sh}><option value="">Select an available vehicle</option>{newVehicles.map((x) => <option key={x.id} value={x.id}>{x.registration_number} - {x.type}, {x.capacity_kg.toLocaleString()} kg</option>)}</select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium">Route type<select className={field} value={nf.route_mode} onChange={(e) => setNf({ ...nf, route_mode: e.target.value })}>{Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <label className="block text-sm font-medium">Tracking
                    <select className={field} value={nf.tracking} onChange={(e) => setNf({ ...nf, tracking: e.target.value })}>
                      <option value="device" disabled={!chosenVehicle?.has_tracker}>Vehicle GPS tracker{chosenVehicle?.has_tracker ? "" : " (none)"}</option><option value="simulated">Simulated (demo)</option><option value="gps">Driver phone GPS</option>
                    </select>
                  </label>
                </div>
                <label className="block text-sm font-medium">Departure (blank = now)<input type="datetime-local" className={field} value={nf.start} onChange={(e) => setNf({ ...nf, start: e.target.value })} /></label>
                {sh && newDrivers.length === 0 && <p className="text-sm text-amber-700">No driver is available right now. Drivers on a trip, off duty or deactivated are not offered.</p>}
                {sh && newVehicles.length === 0 && <p className="text-sm text-amber-700">No available vehicle can carry {sh.weight_kg.toLocaleString()} kg.</p>}
                <p role="alert" className="min-h-5 text-sm text-red-600">{error}</p>
                <div className="flex justify-end gap-2">
                  <button onClick={reset} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Reset</button>
                  <button onClick={create} disabled={!nf.shipment_id || !nf.driver_id || !nf.vehicle_id} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Assign and schedule trip</button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="block text-sm font-medium">Trip <span className="text-red-600">*</span>
                  <select className={field} value={f.trip_id} onChange={(e) => pickTrip(e.target.value)}><option value="">Select a scheduled trip</option>{d.scheduled_trips.map((t) => <option key={t.id} value={t.id}>{t.code} - {t.route}</option>)}</select>
                </label>
                {d.scheduled_trips.length === 0 && <p className="text-sm text-slate-500">No trip is waiting to start. A trip with no departure time starts straight away and can no longer be changed. To give a shipment a driver, use &quot;Unassigned shipments&quot; above.</p>}
                <label className="block text-sm font-medium">Driver <span className="text-red-600">*</span>
                  <select className={field} value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })} disabled={!trip}><option value="">Select a driver</option>{drivers.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name} ({x.status})</option>)}</select>
                </label>
                <label className="block text-sm font-medium">Vehicle <span className="text-red-600">*</span>
                  <select className={field} value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })} disabled={!trip}><option value="">Select a vehicle</option>{vehicles.map((x) => <option key={x.id} value={x.id}>{x.registration_number} - {x.type} ({x.status})</option>)}</select>
                </label>
                <label className="block text-sm font-medium">Assignment date <span className="text-red-600">*</span><input type="date" className={field} value={f.assigned_on} onChange={(e) => setF({ ...f, assigned_on: e.target.value })} /></label>
                {trip && <p className="text-xs text-slate-500">Load on this trip: {trip.weight_kg.toLocaleString()} kg. Vehicles under maintenance, already assigned, or too small are not offered. Only trips that have not started can be changed.</p>}
                <p role="alert" className="min-h-5 text-sm text-red-600">{error}</p>
                <div className="flex justify-end gap-2">
                  <button onClick={reset} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Reset</button>
                  <button onClick={assign} disabled={!f.trip_id || !f.driver_id || !f.vehicle_id} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Assign</button>
                </div>
              </div>
            )}
          </Card>
        </div>
        <Card title={showHist ? "Assignment history" : "Current assignments"} className="lg:col-span-3">
          <div className="mb-3 flex justify-end"><button onClick={() => setShowHist(!showHist)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">{showHist ? "Back to current" : "View history"}</button></div>
          <div className="overflow-x-auto">
            {!showHist ? (
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-slate-500"><tr>{["#", "Driver", "Vehicle", "Trip", "Assigned on", "Status"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{d.current.map((r, i) => <tr key={r.trip_id} className="border-t border-slate-100"><td className="px-3 py-2">{i + 1}</td><td className="px-3 py-2">{r.driver_code} - {r.driver}</td><td className="px-3 py-2">{r.vehicle}</td>
                  <td className="px-3 py-2"><a href={`/trips/${r.trip_id}`} className="text-blue-700 hover:underline">{r.trip_code}</a><span className="block text-xs text-slate-500">{r.route}</span></td><td className="px-3 py-2">{fmtDate(r.assigned_on) || "-"}</td><td className="px-3 py-2"><Pill s={r.status} /></td></tr>)}</tbody>
              </table>
            ) : (
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="text-slate-500"><tr>{["Driver", "Vehicle", "Trip", "Assigned on", "Completion status"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{d.history.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-2">{r.driver_code} - {r.driver}</td><td className="px-3 py-2">{r.vehicle}</td><td className="px-3 py-2">{r.trip_code}<span className="block text-xs text-slate-500">{r.route}</span></td><td className="px-3 py-2">{fmtDate(r.assigned_on)}</td><td className="px-3 py-2"><Pill s={r.status} /></td></tr>)}</tbody>
              </table>
            )}
            {((!showHist && d.current.length === 0) || (showHist && d.history.length === 0)) && <p className="py-6 text-center text-slate-500">{showHist ? "No assignments yet." : "No active assignments yet."}</p>}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Drivers (${d.drivers.length})`}>
          <input className={`${field} mb-3`} placeholder="Search driver..." value={qd} onChange={(e) => setQd(e.target.value)} aria-label="Search drivers" />
          <div className="max-h-72 overflow-y-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr>{["Driver ID", "Name", "License no.", "Status"].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
            <tbody>{dl.map((x) => <tr key={x.id} className="border-t border-slate-100"><td className="px-2 py-1.5">{x.code}</td><td className="px-2 py-1.5">{x.name}</td><td className="px-2 py-1.5">{x.license}</td><td className="px-2 py-1.5"><Pill s={x.status} /></td></tr>)}</tbody></table></div>
        </Card>
        <Card title={`Vehicles (${d.vehicles.length})`}>
          <input className={`${field} mb-3`} placeholder="Search vehicle..." value={qv} onChange={(e) => setQv(e.target.value)} aria-label="Search vehicles" />
          <div className="max-h-72 overflow-y-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr>{["Vehicle no.", "Type", "Capacity", "Status"].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
            <tbody>{vl.map((x) => <tr key={x.id} className="border-t border-slate-100"><td className="px-2 py-1.5">{x.registration_number}</td><td className="px-2 py-1.5">{x.type}</td><td className="px-2 py-1.5">{x.capacity_kg.toLocaleString()} kg</td><td className="px-2 py-1.5"><Pill s={x.status} /></td></tr>)}</tbody></table></div>
        </Card>
      </div>
    </div>
  );
}

export default function Assignments() {
  return <AppShell active="assignments" title="Driver assignment" subtitle="Assign available drivers to vehicles and trips.">{() => <Content />}</AppShell>;
}
