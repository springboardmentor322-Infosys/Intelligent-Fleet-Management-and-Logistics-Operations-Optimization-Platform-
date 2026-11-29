"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, Dialog, DRIVER_STATUS_COLOR, DriverChip, errText, field, fmtDT, initials, routeHeading } from "../dashboard/ui";

const LiveMap = dynamic(() => import("../_components/LiveMap"), { ssr: false, loading: () => <p className="p-6 text-slate-500">Loading map...</p> });
const STATUSES = ["On Route", "At Stop", "Delayed", "Available", "Off Duty", "Deactivated"];
const TILES = [["On Route", "On Route"], ["At Stop", "At Stop"], ["Delayed", "Delayed"], ["Available", "Available"], ["Off Duty", "Off Duty"]];

function Donut({ counts, total }) {
  const r = 42, C = 2 * Math.PI * r;
  let used = 0;
  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Driver status overview">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="12" />
        {STATUSES.map((s) => {
          const len = total ? ((counts[s] || 0) / total) * C : 0;
          const el = <circle key={s} cx="50" cy="50" r={r} fill="none" stroke={DRIVER_STATUS_COLOR[s]} strokeWidth="12" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-used} />;
          used += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><p className="text-3xl font-bold">{total}</p><p className="text-xs text-slate-500">Drivers</p></div></div>
    </div>
  );
}

// Spreadsheet programs run text that starts with = + - @ as a formula, so defuse those.
const cell = (v) => { const s = String(v ?? ""); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };

function Content() {
  const [data, setData] = useState(null);
  const [cities, setCities] = useState([]);
  const [live, setLive] = useState([]);
  const [parked, setParked] = useState([]);
  const [f, setF] = useState({ q: "", status: "", region: "", vehicle: "" });
  const [contact, setContact] = useState(null);
  const [text, setText] = useState("");
  const [cErr, setCErr] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [o, l, p] = await Promise.all([api.get("/drivers/overview"), api.get("/tracking/live"), api.get("/tracking/latest")]);
      setData(o.data); setLive(l.data.trips); setParked(p.data);
    } catch (e) { setError(errText(e)); }
  }, []);
  useEffect(() => { api.get("/locations").then((r) => setCities(r.data)).catch(() => {}); load(); const i = setInterval(() => { if (!document.hidden) load(); }, 4000); return () => clearInterval(i); }, [load]);

  if (!data) return <p className="text-slate-500">{error || "Loading..."}</p>;
  const { counts, drivers, activity } = data;
  const needle = f.q.trim().toLowerCase();
  const rows = drivers.filter((r) => (!f.status || r.status === f.status) && (!f.region || r.region === f.region) && (!f.vehicle || String(r.vehicle_id) === f.vehicle)
    && (!needle || [r.full_name, r.vehicle, r.trip_code, r.location].some((x) => String(x || "").toLowerCase().includes(needle))));
  const regions = [...new Set(drivers.map((r) => r.region).filter(Boolean))];
  const vehicles = [...new Map(drivers.filter((r) => r.vehicle_id).map((r) => [r.vehicle_id, r.vehicle])).entries()];
  const byTrip = Object.fromEntries(drivers.filter((r) => r.trip_id).map((r) => [r.trip_id, r.status]));
  const mapTrips = live.map((t) => ({ ...t, color: DRIVER_STATUS_COLOR[byTrip[t.trip_id]] || "#16a34a", heading: routeHeading(t.points, t.lat, t.lng) }));
  const onRoad = new Set(live.map((t) => t.vehicle_id));
  const idle = parked.filter((p) => !onRoad.has(p.vehicle_id));

  const exportCsv = () => {
    const head = ["#", "Driver", "Vehicle", "Trip", "Location", "Speed km/h", "Status", "Next stop", "ETA"];
    const lines = [head, ...rows.map((r, i) => [i + 1, r.full_name, r.vehicle, r.trip_code, r.location, r.speed, r.status, r.next_stop, r.eta ? new Date(r.eta).toLocaleString() : ""])];
    const url = URL.createObjectURL(new Blob([lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "drivers.csv"; a.click(); URL.revokeObjectURL(url);
  };
  const send = async () => {
    setCErr("");
    try { await api.post(`/drivers/${contact.id}/message`, { text }); setNotice(`Message sent to ${contact.full_name}.`); setContact(null); setText(""); }
    catch (e) { setCErr(errText(e)); }
  };

  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">Total drivers</p><p className="text-3xl font-bold">{counts.total}</p></div>
        {TILES.map(([k, label]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="flex items-center gap-2 text-sm text-slate-500"><span className="h-2.5 w-2.5 rounded-full" style={{ background: DRIVER_STATUS_COLOR[k] }} />{label}</p>
            <p className="text-3xl font-bold">{counts[k]} <span className="text-sm font-medium text-slate-400">{counts.total ? Math.round((100 * counts[k]) / counts.total) : 0}%</span></p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Live driver tracking (all drivers)" className="lg:col-span-2">
          <LiveMap cities={cities} trips={mapTrips} parked={idle} />
          <p className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
            {STATUSES.slice(0, 5).map((s) => <span key={s} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: DRIVER_STATUS_COLOR[s] }} />{s}</span>)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Live positions appear only while a vehicle&apos;s tracker (or the demo simulator) is sending data. Grey trucks show a vehicle&apos;s last known position.</p>
        </Card>
        <div className="space-y-5">
          <Card title="Driver status overview">
            <div className="flex items-center gap-5">
              <Donut counts={counts} total={counts.total} />
              <ul className="space-y-2 text-sm">{STATUSES.map((s) => <li key={s} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: DRIVER_STATUS_COLOR[s] }} />{s}<b className="ml-auto pl-4">{counts[s]}</b></li>)}</ul>
            </div>
          </Card>
          <Card title="Recent driver activity">
            {activity.length === 0 && <p className="text-sm text-slate-500">No driver activity yet.</p>}
            <ul className="space-y-2 text-sm">
              {activity.map((a, i) => (
                <li key={i}><span className="text-slate-400">{fmtDT(a.created_at)}</span> <b>{a.driver}</b> <a href={`/trips/${a.trip_id}`} className="text-blue-700 hover:underline">{a.tracking_code}</a><br /><span className="text-slate-600">{a.status}: {a.note}</span></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Card title="All drivers (live status)">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-52 flex-1 text-sm font-medium">Search<input className={field} placeholder="Driver, vehicle, trip or location" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
          <label className="text-sm font-medium">Status<select className={field} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All status</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="text-sm font-medium">Region<select className={field} value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}><option value="">All regions</option>{regions.map((r) => <option key={r}>{r}</option>)}</select></label>
          <label className="text-sm font-medium">Vehicle<select className={field} value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}><option value="">All vehicles</option>{vehicles.map(([id, reg]) => <option key={id} value={id}>{reg}</option>)}</select></label>
          <button onClick={exportCsv} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Export</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="text-slate-500"><tr>{["#", "Driver name", "Vehicle no.", "Current trip", "Current location", "Speed", "Status", "Next stop", "ETA", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{i + 1}</td>
                  <td className="px-3 py-2"><a href={`/drivers/${r.id}`} className="flex items-center gap-2 font-medium text-blue-700 hover:underline"><span className="grid h-8 w-8 place-items-center rounded-full bg-slate-200 text-xs font-bold text-slate-600">{initials(r.full_name)}</span>{r.full_name}</a></td>
                  <td className="px-3 py-2">{r.vehicle || "-"}</td>
                  <td className="px-3 py-2">{r.trip_id ? <a href={`/trips/${r.trip_id}`} className="text-blue-700 hover:underline">{r.trip_code}</a> : "-"}</td>
                  <td className="px-3 py-2">{r.location || "-"}</td>
                  <td className="px-3 py-2">{r.speed == null ? "-" : `${r.speed} km/h`}</td>
                  <td className="px-3 py-2"><DriverChip s={r.status} /></td>
                  <td className="px-3 py-2">{r.next_stop || "-"}</td>
                  <td className="px-3 py-2">{r.eta ? fmtDT(r.eta) : "-"}</td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2">
                    <a href={`/drivers/${r.id}`} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">View</a>
                    <button onClick={() => { setCErr(""); setText(""); setContact(r); }} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Contact</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-8 text-center text-slate-500">{drivers.length === 0 ? "No drivers yet. Drivers appear here when they sign up with a license number." : "No drivers match these filters."}</p>}
        </div>
        <p className="mt-3 text-xs text-slate-500">To add a driver by hand or link an existing login to a driver record, use the Drivers card on the dashboard.</p>
      </Card>

      {contact && (
        <Dialog title={`Contact ${contact.full_name}`} onClose={() => setContact(null)}>
          <dl className="mb-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Phone</dt><dd>{contact.phone ? <a href={`tel:${contact.phone}`} className="text-blue-700 hover:underline">{contact.phone}</a> : <span className="text-slate-400">Not provided yet</span>}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Email</dt><dd>{contact.email ? <a href={`mailto:${contact.email}`} className="text-blue-700 hover:underline">{contact.email}</a> : <span className="text-slate-400">No login</span>}</dd></div>
          </dl>
          <label className="block text-sm font-medium">Message (appears in the driver&apos;s notifications)<textarea className={field} rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{cErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setContact(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={send} disabled={!text.trim()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Send message</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default function Drivers() {
  return <AppShell active="drivers" title="Drivers" subtitle="Live status of every driver, with their vehicle, trip and location.">{() => <Content />}</AppShell>;
}
