"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, Dialog, errText, field, fmtDT } from "../dashboard/ui";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const STATE = { online: "bg-green-100 text-green-700", offline: "bg-red-100 text-red-700", "never connected": "bg-slate-100 text-slate-600" };
const ago = (s) => (s == null ? "-" : s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`);

function Setup({ d, onClose }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(d.api_key).then(() => setCopied(true)).catch(() => {});
  return (
    <Dialog wide title={`Tracker key for ${d.vehicle_reg}`} onClose={onClose}>
      <p className="text-sm text-slate-600">Copy the key now. It is shown only once and only a fingerprint is stored. If it is lost, use &quot;Rotate key&quot;.</p>
      <div className="my-3 flex items-center gap-2"><code className="flex-1 break-all rounded bg-slate-100 px-3 py-2 text-sm">{d.api_key}</code><button onClick={copy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">{copied ? "Copied" : "Copy"}</button></div>
      <div className="space-y-3 text-sm">
        <div>
          <p className="font-semibold">Option 1: a gateway or tracker that can send HTTP</p>
          <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{`POST ${API}/gps/ingest
X-Device-Key: <the key above>
Content-Type: application/json

{"lat": 17.385, "lng": 78.487, "speed_kmh": 42.5, "timestamp": "2026-10-28T10:15:00Z"}`}</pre>
        </div>
        <div>
          <p className="font-semibold">Option 2: a Traccar server (receives the tracker&apos;s own protocol and forwards it)</p>
          <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{`forward.type    json
forward.url     ${API}/gps/traccar
forward.header  X-Integration-Key: <value of TRACCAR_WEBHOOK_KEY on the FleetFlow server>`}</pre>
          <p className="text-slate-600">In Traccar, the device identifier must be exactly <b>{d.device_uid}</b>.</p>
        </div>
        {d.is_test && (
          <div>
            <p className="font-semibold">Test device: simulated automatically</p>
            <p className="text-slate-600">FleetFlow plays this tracker itself. It reports a parked position now, and drives the route once a trip on this vehicle uses &quot;Vehicle GPS tracker&quot;. Optional: send the same data through the real HTTP path with this command.</p>
            <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{`python -m tools.simulate_tracker --key ${d.api_key} --origin Hyderabad --destination Bangalore`}</pre>
          </div>
        )}
      </div>
      <div className="mt-4 flex justify-end"><button autoFocus onClick={onClose} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">I have saved the key</button></div>
    </Dialog>
  );
}

function Content() {
  const [devices, setDevices] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [f, setF] = useState({ vehicle_id: "", device_uid: "", name: "", is_test: false });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shown, setShown] = useState(null);
  const [pending, setPending] = useState(null); // { id, action } waiting for a second click

  const load = useCallback(() => Promise.all([api.get("/gps/devices"), api.get("/vehicles")]).then(([d, v]) => { setDevices(d.data); setVehicles(v.data); }).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);

  const free = vehicles.filter((v) => !devices.some((d) => d.vehicle_id === v.id));
  const register = async () => {
    setError("");
    try {
      const { data } = await api.post("/gps/devices", { vehicle_id: Number(f.vehicle_id), device_uid: f.device_uid.trim(), name: f.name || undefined, is_test: f.is_test });
      setShown(data); setF({ vehicle_id: "", device_uid: "", name: "", is_test: false }); load();
    } catch (e) { setError(errText(e)); }
  };
  const act = async (d, action) => {
    if (!pending || pending.id !== d.id || pending.action !== action) { setPending({ id: d.id, action }); return; }
    setPending(null); setError("");
    try {
      if (action === "rotate") setShown((await api.post(`/gps/devices/${d.id}/rotate-key`)).data);
      else if (action === "toggle") await api.patch(`/gps/devices/${d.id}`, { active: !d.active });
      else { await api.delete(`/gps/devices/${d.id}`); setNotice("Device removed."); }
      load();
    } catch (e) { setError(errText(e)); }
  };
  const label = (d, action, text, confirmText) => (pending?.id === d.id && pending.action === action ? confirmText : text);

  return (
    <div className="space-y-5">
      <Card title="How vehicle trackers connect">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>A GPS tracker is fitted in the vehicle. It finds its position from GPS satellites and needs no phone.</li>
          <li>It sends its position over a SIM card&apos;s mobile data, usually to the maker&apos;s cloud or to a tracking server such as Traccar. Trackers rarely talk to an application directly.</li>
          <li>That server or gateway forwards each position to FleetFlow, which checks the key, saves the position, updates the trip, shipments and ETA, and pushes it to the map over a WebSocket.</li>
        </ol>
        <p className="mt-2 text-xs text-slate-500">Register each tracker below. A &quot;test device&quot; is for development: its positions are labelled as simulated and must never be mistaken for real tracking. The server simulates a test device itself, so it shows as online within seconds, parks on the map, and drives the route during a trip.</p>
      </Card>

      <Card title="Register a tracker">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium">Vehicle
            <select className={field} value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>
              <option value="">Select a vehicle</option>{free.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">Device ID (IMEI or unique id)<input className={field} value={f.device_uid} onChange={(e) => setF({ ...f, device_uid: e.target.value })} /></label>
          <label className="text-sm font-medium">Label (optional)<input className={field} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium"><input type="checkbox" checked={f.is_test} onChange={(e) => setF({ ...f, is_test: e.target.checked })} />Test device (simulated)</label>
        </div>
        <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{error}</p>
        <button onClick={register} disabled={!f.vehicle_id || f.device_uid.trim().length < 3} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Register tracker</button>
        {free.length === 0 && <p className="mt-2 text-sm text-slate-500">Every vehicle already has a tracker.</p>}
      </Card>

      <Card title={`Trackers (${devices.length})`}>
        {notice && <p role="status" className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{notice}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-slate-500"><tr>{["Vehicle", "Device ID", "Type", "Status", "Last message", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium">{d.vehicle_reg}</td>
                  <td className="px-3 py-2">{d.device_uid}</td>
                  <td className="px-3 py-2">{d.is_test ? "Test (simulated)" : "Real tracker"}</td>
                  <td className="px-3 py-2">{d.active ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE[d.state]}`}>{d.state}</span> : <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600">deactivated</span>}{d.active && d.state === "never connected" && !d.is_test && <span className="block text-xs text-slate-500">Waiting for the tracker&apos;s first message</span>}</td>
                  <td className="px-3 py-2">{d.last_seen_at ? `${fmtDT(d.last_seen_at)} (${ago(d.seconds_since_seen)})` : "-"}</td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2">
                    <button onClick={() => act(d, "rotate")} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">{label(d, "rotate", "Rotate key", "Confirm: old key stops working")}</button>
                    <button onClick={() => act(d, "toggle")} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">{label(d, "toggle", d.active ? "Deactivate" : "Activate", "Confirm")}</button>
                    <button onClick={() => act(d, "remove")} className="rounded border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50">{label(d, "remove", "Remove", "Confirm remove")}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {devices.length === 0 && <p className="py-8 text-center text-slate-500">No trackers registered yet.</p>}
        </div>
      </Card>
      {shown && <Setup d={shown} onClose={() => setShown(null)} />}
    </div>
  );
}

export default function Devices() {
  return <AppShell active="devices" title="GPS devices" subtitle="Trackers fitted in vehicles, and how their positions reach FleetFlow.">{() => <Content />}</AppShell>;
}
