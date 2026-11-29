"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import api from "../../../lib/api";
import AppShell from "../../_components/AppShell";
import { Card, Chip, Dialog, errText, field, fmtDT, hm, MODE_LABEL, SOURCE_LABEL, Stepper, tripCode } from "../../dashboard/ui";

const BUTTON = { Cancelled: "Cancel shipment", Delayed: "Mark delayed", "In Transit": "Back in transit" };
const DOT = { Created: "bg-slate-400", Assigned: "bg-purple-500", "In Transit": "bg-blue-500", Delayed: "bg-red-500", Delivered: "bg-green-600", Cancelled: "bg-slate-300" };
const Row = ({ k, children }) => <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{children}</dd></div>;

function Content({ me }) {
  const { id } = useParams();
  const canDispatch = ["administrator", "fleet_manager", "dispatcher"].includes(me.role);
  const [d, setD] = useState(null);
  const [cities, setCities] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [panel, setPanel] = useState(false);
  const [edit, setEdit] = useState(null);
  const [eErr, setEErr] = useState("");

  const load = useCallback(() => api.get(`/shipments/${id}`).then((r) => setD(r.data)).catch((e) => setError(errText(e))), [id]);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);
  useEffect(() => { api.get("/locations").then((r) => setCities(r.data)).catch(() => {}); }, []);

  const setStatus = async (status) => {
    if (status === "Cancelled" && !confirm) { setConfirm(true); return; }
    setError(""); setConfirm(false);
    try { await api.post(`/shipments/${id}/status`, { status, note: note || undefined }); setNote(""); setPanel(false); setNotice(`Status changed to ${status}.`); load(); }
    catch (e) { setError(errText(e)); }
  };
  const saveEdit = async () => {
    setEErr("");
    try { await api.patch(`/shipments/${id}`, { ...edit, weight_kg: Number(edit.weight_kg) }); setEdit(null); setNotice("Shipment updated."); load(); }
    catch (e) { setEErr(errText(e)); }
  };

  if (!d) return <p className="text-slate-500">{error || "Loading..."}</p>;
  const delta = d.delivery?.delta_min;
  const canUpdate = canDispatch && d.manual_statuses.length > 0;
  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <a href="/shipments" aria-label="Back to shipments" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Back</a>
        <h2 className="text-xl font-bold">{d.tracking_code}</h2><Chip s={d.status} />
        <div className="ml-auto flex gap-2">
          {canDispatch && d.can_edit && <button onClick={() => { setEErr(""); setEdit({ origin: d.origin, destination: d.destination, cargo: d.cargo, weight_kg: d.weight_kg }); }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Edit details</button>}
          {canUpdate && <button onClick={() => setPanel(true)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">Update Status</button>}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Shipment" className="lg:col-span-2">
          <p className="text-lg font-semibold">{d.origin} to {d.destination}</p>
          <p className="mb-4 text-sm text-slate-600">{d.cargo} | {d.weight_kg.toLocaleString()} kg</p>
          <Stepper events={d.events} status={d.status} />
          {d.status === "Delayed" && <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">Delayed: the ETA has slipped more than {Math.round(d.delay_threshold * 100)}% past the planned trip time.</p>}
        </Card>
        <Card title="Assigned trip">
          {!d.trip && <p className="text-sm text-slate-500">Not assigned to a trip yet. Schedule one from the Trips page.</p>}
          {d.trip && (
            <dl>
              <Row k="Trip"><a href={`/trips/${d.trip.id}`} className="text-blue-700 hover:underline">{tripCode(d.trip.id)}</a> <Chip s={d.trip.status} /></Row>
              <Row k="Vehicle">{d.trip.vehicle}</Row>
              <Row k="Driver">{d.trip.driver}</Row>
              <Row k="ETA">{["In Transit", "Delayed", "Delivered"].includes(d.status) ? fmtDT(d.eta) : "-"}</Row>
              <Row k="Route">{MODE_LABEL[d.trip.route_mode]}, {d.trip.distance_km} km, {hm(d.trip.duration_min)}</Row>
              <Row k="Tracking">{SOURCE_LABEL[d.trip.tracking_mode]}</Row>
            </dl>
          )}
        </Card>
      </div>

      {d.delivery && (
        <Card title="Delivery performance">
          <p className="text-sm">Delivered {fmtDT(d.delivery.delivered_at)}, against an original ETA of {fmtDT(d.delivery.original_eta)}:{" "}
            <b className={delta > 0 ? "text-red-700" : "text-green-700"}>{delta === 0 ? "on time" : `${Math.abs(delta)} min ${delta > 0 ? "late" : "early"}`}</b>.</p>
        </Card>
      )}

      <Card title="Status history">
        <ol className="space-y-3 text-sm">
          {[...d.events].reverse().map((e, i) => (
            <li key={i} className="flex gap-3">
              <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${DOT[e.status] || "bg-slate-400"}`} />
              <span><b>{e.status}</b> <span className="text-slate-500">{fmtDT(e.created_at)}</span><br /><span className="text-slate-700">{e.note}</span></span>
            </li>
          ))}
        </ol>
      </Card>

      {panel && (
        <Dialog title="Update status" onClose={() => { setPanel(false); setConfirm(false); }}>
          <p className="mb-3 text-sm text-slate-600">Only changes the workflow allows are offered. Assigned, In Transit and Delivered follow trip actions.</p>
          <label className="mb-3 block text-sm font-medium">Note (optional)<input className={field} maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            {d.manual_statuses.map((s) => (
              <button key={s} onClick={() => setStatus(s)} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${s === "Cancelled" ? "border-red-300 text-red-600 hover:bg-red-50" : "border-slate-300 hover:bg-slate-50"}`}>
                {s === "Cancelled" && confirm ? "Confirm cancel" : BUTTON[s]}
              </button>
            ))}
          </div>
          {d.trip && d.trip.status === "In Progress" && (
            <p className="mt-3 text-sm text-slate-600">To mark this shipment delivered, confirm delivery on its trip: <a href={`/trips/${d.trip.id}`} className="text-blue-700 hover:underline">open {tripCode(d.trip.id)}</a>.</p>
          )}
          <div className="mt-4 flex justify-end">
            <button autoFocus onClick={() => { setPanel(false); setConfirm(false); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Back</button>
          </div>
        </Dialog>
      )}

      {edit && (
        <Dialog title="Edit shipment" onClose={() => setEdit(null)}>
          <div className="grid grid-cols-2 gap-3">
            {[["origin", "From"], ["destination", "To"]].map(([k, label]) => (
              <label key={k} className="text-sm font-medium">{label}<select className={field} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
            ))}
          </div>
          <label className="mt-3 block text-sm font-medium">Cargo<input className={field} value={edit.cargo} onChange={(e) => setEdit({ ...edit, cargo: e.target.value })} /></label>
          <label className="mt-3 block text-sm font-medium">Weight (kg)<input type="number" min="1" className={field} value={edit.weight_kg} onChange={(e) => setEdit({ ...edit, weight_kg: e.target.value })} /></label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{eErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={saveEdit} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default function ShipmentDetails() {
  return <AppShell active="shipments" title="Shipment details" subtitle="Status, assigned trip, ETA and the full history of changes.">{(me) => <Content me={me} />}</AppShell>;
}
