"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, Chip, Dialog, errText, field, fmtDT, hm, MODE_LABEL } from "../dashboard/ui";

const STATUSES = ["Created", "Assigned", "In Transit", "Delayed", "Delivered", "Cancelled"];
const planFor = (sh, start) => api.post("/routes/plan", { origin: sh.origin, destination: sh.destination, depart_at: start ? new Date(start).toISOString() : undefined }).then((r) => r.data);

// What can be chosen in the schedule dialog right now (depends on which shipments are ticked).
function derive(sch) {
  const total = sch.sh.weight_kg + sch.candidates.filter((c) => sch.picked.includes(c.id)).reduce((a, c) => a + c.weight_kg, 0);
  const fits = sch.vehicles.filter((v) => v.capacity_kg >= total);
  return { total, freeV: fits.filter((v) => !sch.busyV.has(v.id)), hiddenV: fits.filter((v) => sch.busyV.has(v.id)).length, freeD: sch.drivers.filter((d) => !sch.busyD.has(d.id)) };
}

function Content({ me }) {
  const canDispatch = ["administrator", "fleet_manager", "dispatcher"].includes(me.role);
  const [rows, setRows] = useState([]);
  const [delayed, setDelayed] = useState([]);
  const [cities, setCities] = useState([]);
  const [f, setF] = useState({ q: "", status: "" });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [cf, setCf] = useState(null);
  const [cErr, setCErr] = useState("");
  const [sch, setSch] = useState(null);
  const [sErr, setSErr] = useState("");
  const [delId, setDelId] = useState(null);

  const load = useCallback(() => Promise.all([
    api.get("/shipments", { params: { q: f.q || undefined, status: f.status || undefined } }),
    api.get("/shipments", { params: { status: "Delayed" } }),
  ]).then(([a, b]) => { setRows(a.data); setDelayed(b.data); }).catch((e) => setError(errText(e))), [f]);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);
  useEffect(() => { api.get("/locations").then((r) => setCities(r.data)).catch(() => {}); }, []);

  const createShipment = async () => {
    setCErr("");
    try { await api.post("/shipments", { ...cf, weight_kg: Number(cf.weight_kg) }); setCf(null); setNotice("Shipment created."); load(); }
    catch (e) { setCErr(errText(e)); }
  };

  const openSchedule = async (sh) => {
    setSErr("");
    try {
      const [v, d, tr, cand, options] = await Promise.all([api.get("/vehicles"), api.get("/drivers"), api.get("/trips"), api.get("/shipments", { params: { status: "Created" } }), planFor(sh, "")]);
      const open = tr.data.filter((t) => t.status === "Scheduled" || t.status === "In Progress");
      setSch({
        sh, options, start: "", mode: "fastest", tracking: "simulated", vehicle_id: "", driver_id: "", picked: [],
        vehicles: v.data.filter((x) => x.status !== "Maintenance"), drivers: d.data,
        busyV: new Set(open.map((t) => t.vehicle_id)), busyD: new Set(open.map((t) => t.driver_id)),
        candidates: cand.data.filter((x) => x.id !== sh.id && x.origin === sh.origin && x.destination === sh.destination),
      });
    } catch (e) { setError(errText(e)); }
  };
  const changeStart = async (start) => {
    setSch((p) => ({ ...p, start }));
    try { const options = await planFor(sch.sh, start); setSch((p) => ({ ...p, options })); } catch {}
  };
  const togglePick = (id) => setSch({ ...sch, vehicle_id: "", picked: sch.picked.includes(id) ? sch.picked.filter((x) => x !== id) : [...sch.picked, id] });
  const pickVehicle = (val) => {
    const v = sch.vehicles.find((x) => x.id === Number(val));
    const usual = v && v.driver_id && !sch.busyD.has(v.driver_id) ? String(v.driver_id) : sch.driver_id;
    setSch({ ...sch, vehicle_id: val, driver_id: usual });
  };
  const schedule = async () => {
    setSErr("");
    try {
      await api.post("/trips", {
        shipment_ids: [sch.sh.id, ...sch.picked], vehicle_id: Number(sch.vehicle_id), driver_id: sch.driver_id ? Number(sch.driver_id) : undefined,
        route_mode: sch.mode, tracking_mode: sch.tracking, scheduled_start: sch.start ? new Date(sch.start).toISOString() : undefined,
      });
      setNotice(`Trip scheduled for ${sch.sh.tracking_code}${sch.picked.length ? ` and ${sch.picked.length} more` : ""}.`); setSch(null); load();
    } catch (e) { setSErr(errText(e)); }
  };
  const cancel = async (id) => {
    if (delId !== id) { setDelId(id); return; }
    try { await api.post(`/shipments/${id}/cancel`); } catch (e) { setError(errText(e)); }
    setDelId(null); load();
  };
  const dv = sch && derive(sch);

  return (
    <div className="space-y-5">
      {delayed.length > 0 && (
        <Card title={`Delayed shipments (${delayed.length})`} className="border-red-300 bg-red-50">
          <ul className="space-y-1 text-sm">
            {delayed.map((r) => (
              <li key={r.id}><a href={`/shipments/${r.id}`} className="font-semibold text-red-700 hover:underline">{r.tracking_code}</a> {r.origin} to {r.destination}, {r.vehicle}, new ETA {fmtDT(r.eta)}</li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="All shipments">
        {notice && <p role="status" className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
        {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1 text-sm font-medium">Search<input className={field} placeholder="Code or city" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
          <label className="text-sm font-medium">Status
            <select className={field} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
          {canDispatch && <button onClick={() => { setCErr(""); setCf({ origin: cities[0]?.name || "", destination: cities[1]?.name || "", cargo: "", weight_kg: "" }); }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Create Shipment</button>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="text-slate-500"><tr>{["Code", "Route", "Cargo", "Vehicle", "Status", "Progress", "ETA", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium"><a href={`/shipments/${r.id}`} className="text-blue-700 hover:underline">{r.tracking_code}</a></td>
                  <td className="px-3 py-2">{r.origin} to {r.destination}</td>
                  <td className="px-3 py-2">{r.cargo}<br /><span className="text-xs text-slate-500">{r.weight_kg.toLocaleString()} kg</span></td>
                  <td className="px-3 py-2">{r.vehicle || <span className="text-slate-400">Unassigned</span>}{r.driver && <><br /><span className="text-xs text-slate-500">{r.driver}</span></>}</td>
                  <td className="px-3 py-2"><Chip s={r.status} /></td>
                  <td className="px-3 py-2">{r.trip_status === "In Progress" || r.status === "Delivered" ? `${Math.round(r.progress * 100)}%` : "-"}</td>
                  <td className="px-3 py-2">{["In Transit", "Delayed", "Delivered"].includes(r.status) ? fmtDT(r.eta) : "-"}</td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2">
                    <a href={`/shipments/${r.id}`} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Details</a>
                    {canDispatch && r.status === "Created" && <a href={`/trips/new?shipment=${r.id}`} className="rounded border border-blue-400 px-2 py-1 text-blue-700 hover:bg-blue-50">Schedule trip</a>}
                    {canDispatch && !["Delivered", "Cancelled"].includes(r.status) && <button onClick={() => cancel(r.id)} className="rounded border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50">{delId === r.id ? "Confirm cancel" : "Cancel"}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-8 text-center text-slate-500">No shipments match. Create one, or run the sample data script.</p>}
        </div>
      </Card>

      {cf && (
        <Dialog title="New shipment" onClose={() => setCf(null)}>
          <div className="grid grid-cols-2 gap-3">
            {[["origin", "From"], ["destination", "To"]].map(([k, label]) => (
              <label key={k} className="text-sm font-medium">{label}<select className={field} value={cf[k]} onChange={(e) => setCf({ ...cf, [k]: e.target.value })}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
            ))}
          </div>
          <label className="mt-3 block text-sm font-medium">Cargo<input autoFocus className={field} value={cf.cargo} onChange={(e) => setCf({ ...cf, cargo: e.target.value })} /></label>
          <label className="mt-3 block text-sm font-medium">Weight (kg)<input type="number" min="1" className={field} value={cf.weight_kg} onChange={(e) => setCf({ ...cf, weight_kg: e.target.value })} /></label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{cErr}</p>
          <div className="mt-2 flex justify-end gap-2">
            <button onClick={() => setCf(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={createShipment} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Create</button>
          </div>
        </Dialog>
      )}

      {sch && (
        <Dialog wide title={`Schedule trip for ${sch.sh.tracking_code}`} onClose={() => setSch(null)}>
          <p className="mb-3 text-sm text-slate-600">{sch.sh.origin} to {sch.sh.destination}. Pick a route; times account for traffic at the departure hour.</p>
          {sch.candidates.length > 0 && (
            <fieldset className="mb-3 rounded-lg border border-slate-200 p-3 text-sm">
              <legend className="px-1 font-medium">Also carry on this trip (same origin and destination)</legend>
              {sch.candidates.map((c) => (
                <label key={c.id} className="flex items-center gap-2 py-0.5"><input type="checkbox" checked={sch.picked.includes(c.id)} onChange={() => togglePick(c.id)} />{c.tracking_code}: {c.cargo}, {c.weight_kg.toLocaleString()} kg</label>
              ))}
            </fieldset>
          )}
          <p className="mb-3 text-sm">Total load: <b>{dv.total.toLocaleString()} kg</b></p>
          <div className="mb-3 grid gap-3 sm:grid-cols-2">
            {sch.options.map((o) => (
              <button key={o.mode} onClick={() => setSch({ ...sch, mode: o.mode })} aria-pressed={sch.mode === o.mode}
                className={`rounded-lg border p-3 text-left text-sm ${sch.mode === o.mode ? "border-blue-600 ring-2 ring-blue-200" : "border-slate-300 hover:bg-slate-50"}`}>
                <b>{MODE_LABEL[o.mode]}</b>
                <span className="block text-slate-600">{o.distance_km} km - {hm(o.duration_min)} - {o.fuel_l} L fuel</span>
                <span className="block text-slate-500">Traffic delay {o.traffic_delay_min} min</span>
                <span className="block text-xs text-slate-500">{o.path.join(" > ")}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Vehicle
              <select className={field} value={sch.vehicle_id} onChange={(e) => pickVehicle(e.target.value)}>
                <option value="">Select a vehicle</option>{dv.freeV.map((v) => <option key={v.id} value={v.id}>{v.registration_number} ({v.capacity_kg.toLocaleString()} kg)</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">Driver
              <select className={field} value={sch.driver_id} onChange={(e) => setSch({ ...sch, driver_id: e.target.value })}>
                <option value="">Select a driver</option>{dv.freeD.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">Departure (blank = now)<input type="datetime-local" className={field} value={sch.start} onChange={(e) => changeStart(e.target.value)} /></label>
            <label className="text-sm font-medium">Tracking
              <select className={field} value={sch.tracking} onChange={(e) => setSch({ ...sch, tracking: e.target.value })}>
                <option value="simulated">Simulated GPS (demo, starts automatically)</option>
                <option value="gps">Driver phone GPS (the driver starts the trip)</option>
              </select>
            </label>
          </div>
          {dv.hiddenV > 0 && <p className="mt-2 text-sm text-slate-500">{dv.hiddenV} suitable vehicle(s) are hidden because they already have a scheduled or running trip.</p>}
          {dv.freeV.length === 0 && <p className="mt-2 text-sm text-amber-700">No free vehicle can carry {dv.total.toLocaleString()} kg and is out of maintenance.</p>}
          {sch.drivers.length - dv.freeD.length > 0 && <p className="mt-1 text-sm text-slate-500">{sch.drivers.length - dv.freeD.length} driver(s) are hidden because they already have a scheduled or running trip.</p>}
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{sErr}</p>
          <div className="mt-2 flex justify-end gap-2">
            <button onClick={() => setSch(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={schedule} disabled={!sch.vehicle_id || !sch.driver_id} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Schedule trip</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default function Shipments() {
  return <AppShell active="shipments" title="Shipments" subtitle="Create shipments, schedule trips, and follow delivery status.">{(me) => <Content me={me} />}</AppShell>;
}
