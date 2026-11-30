"use client";
import { useState } from "react";
import api from "../../lib/api";
import { Card, DriverChip, errText, fmtDate, fmtDT } from "../dashboard/ui";
import { openDataUrl } from "./imageTools";

const Row = ({ k, children }) => <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{children}</dd></div>;
const V = ({ v }) => (v == null || v === "" ? <span className="font-normal text-slate-400">Not provided yet</span> : v);
const NOTE = { "On Route": "Driver is currently on an active trip.", "At Stop": "Driver is on a trip and not moving right now.", Delayed: "Driver's trip is running behind schedule.",
  Available: "Driver is available for a new trip.", "Off Duty": "Driver is off duty.", Deactivated: "This account is deactivated." };

// The information cards shared by the admin's driver page and the driver's own profile page.
export default function DriverProfileView({ p, docPath, onVerify }) {
  const [err, setErr] = useState("");
  const { license: lic, performance: perf, trip: t, vehicle: v } = p;
  const viewDoc = async () => {
    setErr("");
    try { openDataUrl((await api.get(docPath)).data.data_url); } catch (e) { setErr(errText(e)); }
  };
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Personal information">
          <dl>
            <Row k="Full name">{p.full_name}</Row><Row k="Driver ID">{p.code}</Row>
            <Row k="Phone number"><V v={p.phone} /></Row><Row k="Email"><V v={p.email} /></Row>
            <Row k="Address"><V v={p.address} /></Row><Row k="Emergency contact"><V v={p.emergency_contact} /></Row>
          </dl>
        </Card>
        <Card title="License information">
          <dl>
            <Row k="License number">{lic.number}</Row><Row k="License type"><V v={lic.type} /></Row>
            <Row k="Issue date"><V v={fmtDate(lic.issue_date)} /></Row><Row k="Expiry date"><V v={fmtDate(lic.expiry_date)} /></Row>
            <Row k="Document">{lic.has_document ? <button onClick={viewDoc} className="text-blue-700 hover:underline">View document</button> : <span className="font-normal text-slate-400">Not uploaded yet</span>}</Row>
            <Row k="Status"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${lic.verified ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>{lic.verified ? "Verified" : "Not verified"}</span></Row>
          </dl>
          {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
          {onVerify && <button onClick={() => onVerify(!lic.verified)} disabled={!lic.verified && !lic.has_document} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">{lic.verified ? "Remove verification" : "Verify documents"}</button>}
          {onVerify && !lic.has_document && !lic.verified && <p className="mt-1 text-xs text-slate-500">The driver has not uploaded a document to verify yet.</p>}
        </Card>
        <Card title="Assigned vehicle">
          {!v && <p className="text-sm text-slate-500">No vehicle assigned.</p>}
          {v && <dl><Row k="Vehicle no.">{v.registration_number}</Row><Row k="Vehicle type">{v.type}</Row><Row k="Fuel type">{v.fuel_type}</Row><Row k="Capacity">{v.capacity_kg.toLocaleString()} kg</Row><Row k="Status">{v.status}</Row></dl>}
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Current trip">
          {!t && <p className="text-sm text-slate-500">Not on a trip right now.</p>}
          {t && <dl><Row k="Trip ID"><a href={`/trips/${t.id}`} className="text-blue-700 hover:underline">{t.code}</a></Row><Row k="Route">{t.route}</Row><Row k="Start">{fmtDT(t.started_at)}</Row><Row k="Estimated arrival">{fmtDT(t.eta)}</Row>
            <Row k="Current location">{t.location}</Row><Row k="Next stop">{t.next_stop}</Row></dl>}
        </Card>
        <Card title="Driver status">
          <div className="rounded-lg bg-slate-50 p-3"><DriverChip s={p.status} /><p className="mt-1 text-sm text-slate-600">{NOTE[p.status]}</p></div>
          <dl className="mt-2">
            <Row k="Last updated">{p.last_updated ? fmtDT(p.last_updated) : "-"}</Row><Row k="Current location">{p.location || "-"}</Row>
            <Row k="Speed">{t ? `${t.speed} km/h` : "-"}</Row><Row k="ETA">{t ? fmtDT(t.eta) : "-"}</Row>
          </dl>
        </Card>
        <Card title="Basic performance">
          <dl>
            <Row k="Total trips">{perf.total_trips}</Row><Row k="Successful deliveries">{perf.successful_deliveries}</Row><Row k="Delayed deliveries">{perf.delayed_deliveries}</Row>
            <Row k="On-time delivery rate">{perf.on_time_rate == null ? <span className="font-normal text-slate-400">No completed trips yet</span> : <span className="text-green-700">{perf.on_time_rate}%</span>}</Row>
            <Row k="Total distance">{perf.distance_km.toLocaleString()} km</Row>
          </dl>
        </Card>
      </div>
    </div>
  );
}
