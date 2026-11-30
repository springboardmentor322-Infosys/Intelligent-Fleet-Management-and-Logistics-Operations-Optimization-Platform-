"use client";
import { useEffect, useState } from "react";
import api from "../../../lib/api";
import AppShell from "../../_components/AppShell";
import { Card, errText, field, hm, MODE_LABEL } from "../../dashboard/ui";

function Content({ me }) {
  const canDispatch = ["administrator", "fleet_manager", "dispatcher"].includes(me.role);
  const [cities, setCities] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [created, setCreated] = useState([]);
  const [busy, setBusy] = useState({ v: new Set(), d: new Set() });
  const [f, setF] = useState({ origin: "", destination: "", vehicle_id: "", driver_id: "", start: "", mode: "fastest", tracking: "simulated" });
  const [picked, setPicked] = useState([]);
  const [options, setOptions] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/locations"), api.get("/vehicles"), api.get("/drivers"), api.get("/trips"), api.get("/shipments", { params: { status: "Created" } })]).then(([l, v, d, t, s]) => {
      const open = t.data.filter((x) => x.status === "Scheduled" || x.status === "In Progress");
      setCities(l.data); setVehicles(v.data.filter((x) => x.status !== "Maintenance")); setDrivers(d.data); setCreated(s.data);
      setBusy({ v: new Set(open.map((x) => x.vehicle_id)), d: new Set(open.map((x) => x.driver_id)) });
      const want = Number(new URLSearchParams(window.location.search).get("shipment"));
      const pre = s.data.find((x) => x.id === want);
      setF((p) => ({ ...p, origin: pre ? pre.origin : l.data[0]?.name || "", destination: pre ? pre.destination : l.data[1]?.name || "" }));
      if (pre) setPicked([pre.id]);
    }).catch((e) => setError(errText(e)));
  }, []);

  useEffect(() => {
    if (!f.origin || !f.destination || f.origin === f.destination) { setOptions([]); return; }
    api.post("/routes/plan", { origin: f.origin, destination: f.destination, depart_at: f.start ? new Date(f.start).toISOString() : undefined })
      .then((r) => setOptions(r.data)).catch(() => setOptions([]));
  }, [f.origin, f.destination, f.start]);

  const candidates = created.filter((x) => x.origin === f.origin && x.destination === f.destination);
  const chosen = candidates.filter((x) => picked.includes(x.id));
  const total = chosen.reduce((a, x) => a + x.weight_kg, 0);
  const freeV = vehicles.filter((v) => !busy.v.has(v.id) && v.capacity_kg >= total);
  const freeD = drivers.filter((d) => !busy.d.has(d.id) && !d.off_duty && d.active !== false);
  const unavailable = drivers.filter((d) => d.off_duty || d.active === false);
  const selVeh = vehicles.find((v) => String(v.id) === f.vehicle_id);
  const pickVehicle = (val) => {
    const v = vehicles.find((x) => x.id === Number(val));
    const tracking = v?.has_tracker ? "device" : f.tracking === "device" ? "simulated" : f.tracking; // use the tracker when the vehicle has one
    setF({ ...f, vehicle_id: val, tracking, driver_id: v && v.driver_id && freeD.some((x) => x.id === v.driver_id) ? String(v.driver_id) : f.driver_id });
  };
  const create = async () => {
    setError("");
    try {
      await api.post("/trips", { shipment_ids: chosen.map((x) => x.id), vehicle_id: Number(f.vehicle_id), driver_id: f.driver_id ? Number(f.driver_id) : undefined,
        route_mode: f.mode, tracking_mode: f.tracking, scheduled_start: f.start ? new Date(f.start).toISOString() : undefined });
      window.location.href = "/trips";
    } catch (e) { setError(errText(e)); }
  };

  if (!canDispatch) return <p className="text-slate-600">Only dispatchers, fleet managers and administrators can schedule trips.</p>;
  return (
    <Card title="Schedule Trip" className="max-w-3xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Trip ID<input className={`${field} bg-slate-50`} value="Assigned when created" readOnly /></label>
        <label className="text-sm font-medium">Departure date and time (blank = now)<input type="datetime-local" className={field} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
        <label className="text-sm font-medium">Origin<select className={field} value={f.origin} onChange={(e) => { setF({ ...f, origin: e.target.value, vehicle_id: "" }); setPicked([]); }}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label className="text-sm font-medium">Destination<select className={field} value={f.destination} onChange={(e) => { setF({ ...f, destination: e.target.value, vehicle_id: "" }); setPicked([]); }}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label className="text-sm font-medium">Route
          <select className={field} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
            {options.map((o) => <option key={o.mode} value={o.mode}>{MODE_LABEL[o.mode]} ({o.distance_km} km, {hm(o.duration_min)})</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Tracking
          <select className={field} value={f.tracking} onChange={(e) => setF({ ...f, tracking: e.target.value })}>
            <option value="device" disabled={!selVeh?.has_tracker}>Vehicle GPS tracker{selVeh?.has_tracker ? "" : " (this vehicle has none)"}</option>
            <option value="simulated">Simulated GPS (demo, starts automatically)</option>
            <option value="gps">Driver phone GPS (backup, the driver starts the trip)</option>
          </select>
        </label>
      </div>

      <fieldset className="mt-4 rounded-lg border border-slate-200 p-3 text-sm">
        <legend className="px-1 font-medium">Associated shipments (same origin and destination, not yet assigned)</legend>
        {candidates.length === 0 && <p className="text-slate-500">No unassigned shipments from {f.origin} to {f.destination}. Create one on the Shipments page.</p>}
        {candidates.map((c) => (
          <label key={c.id} className="flex items-center gap-2 py-0.5"><input type="checkbox" checked={picked.includes(c.id)} onChange={() => { setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id]); setF({ ...f, vehicle_id: "" }); }} />{c.tracking_code}: {c.cargo}, {c.weight_kg.toLocaleString()} kg</label>
        ))}
      </fieldset>
      <p className="mt-2 text-sm">Total load: <b>{total.toLocaleString()} kg</b></p>

      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">Vehicle
          <select className={field} value={f.vehicle_id} onChange={(e) => pickVehicle(e.target.value)}>
            <option value="">Select a vehicle</option>{freeV.map((v) => <option key={v.id} value={v.id}>{v.registration_number} ({v.capacity_kg.toLocaleString()} kg)</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Driver
          <select className={field} value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })}>
            <option value="">Select a driver</option>{freeD.map((d) => <option key={d.id} value={d.id}>{d.full_name} (license {d.license_number})</option>)}
          </select>
        </label>
      </div>
      {freeV.length === 0 && total > 0 && <p className="mt-2 text-sm text-amber-700">No free vehicle can carry {total.toLocaleString()} kg and is out of maintenance.</p>}
      <p className="mt-1 text-xs text-slate-500">Vehicles and drivers already on a scheduled or running trip are hidden, so assignments cannot conflict.</p>
      {unavailable.length > 0 && <p className="text-xs text-amber-700">Hidden because they are off duty or deactivated: {unavailable.map((d) => d.full_name).join(", ")}.</p>}
      {selVeh?.driver_id && !freeD.some((x) => x.id === selVeh.driver_id) && <p className="text-xs text-amber-700">This vehicle&apos;s usual driver ({selVeh.driver_name}) is not available right now (off duty, deactivated or already on a trip). Choose another driver.</p>}
      <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{error}</p>
      <button onClick={create} disabled={!chosen.length || !f.vehicle_id || !f.driver_id} className="w-full rounded-lg bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Create Trip</button>
    </Card>
  );
}

export default function NewTrip() {
  return <AppShell active="trips" title="Trip scheduling" subtitle="Connect shipments, a vehicle, a driver and a route.">{(me) => <Content me={me} />}</AppShell>;
}
