"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import api from "../../../lib/api";
import AppShell from "../../_components/AppShell";
import DriverProfileView from "../../_components/DriverProfileView";
import { Card, Dialog, DriverChip, errText, field, fmtDate, fmtDT } from "../../dashboard/ui";

const Blank = () => <span className="text-slate-400">Not provided yet</span>;

function Content({ me }) {
  const { id } = useParams();
  const canManage = ["administrator", "fleet_manager"].includes(me.role);
  const [p, setP] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [more, setMore] = useState(false);
  const [dlg, setDlg] = useState(null); // "edit" | "vehicle" | "message" | "deactivate"
  const [form, setForm] = useState({});
  const [vehicles, setVehicles] = useState([]);
  const [fErr, setFErr] = useState("");

  const load = useCallback(() => api.get(`/drivers/${id}`).then((r) => setP(r.data)).catch((e) => setError(errText(e))), [id]);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 8000); return () => clearInterval(i); }, [load]);

  const run = async (fn, ok) => { setFErr(""); setError(""); try { const r = await fn(); if (r?.data?.id) setP(r.data); setDlg(null); setMore(false); if (ok) setNotice(ok); } catch (e) { setFErr(errText(e)); setError(errText(e)); } };
  const openEdit = () => { setFErr(""); setForm({ full_name: p.full_name, phone: p.phone || "", address: p.address || "", emergency_contact: p.emergency_contact || "", license_number: p.license.number, license_type: p.license.type || "", license_issue_date: p.license.issue_date || "", license_expiry: p.license.expiry_date || "" }); setDlg("edit"); };
  const openVehicle = async () => { setFErr(""); setForm({ vehicle_id: p.vehicle ? String(p.vehicle.id) : "" }); try { setVehicles((await api.get("/vehicles")).data); } catch {} setDlg("vehicle"); };

  if (!p) return <p className="text-slate-500">{error || "Loading..."}</p>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="space-y-5">
      <a href="/drivers" className="text-sm text-blue-700 hover:underline">Back to drivers</a>
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && !dlg && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <Card title="Driver profile">
        <div className="flex flex-wrap gap-6">
          <div className="flex flex-col items-center gap-2">
            {p.photo ? <img src={p.photo} alt={`${p.full_name}`} className="h-28 w-28 rounded-full object-cover" /> : <div className="grid h-28 w-28 place-items-center rounded-full bg-slate-100 text-slate-300" aria-label="No photo yet"><svg viewBox="0 0 24 24" className="h-16 w-16" fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" /></svg></div>}
            <DriverChip s={p.status} />
          </div>
          <div className="min-w-60 flex-1 space-y-1">
            <h2 className="text-2xl font-bold">{p.full_name}</h2>
            <p className="text-slate-500">Driver ID: {p.code}</p>
            <p className="text-sm">Phone: {p.phone || <Blank />}</p>
            <p className="text-sm">Email: {p.email || <Blank />}</p>
            <p className="text-sm">Address: {p.address || <Blank />}</p>
            <p className="text-xs text-slate-500">The photo and other details stay blank until the driver adds them in their own profile.</p>
          </div>
          <div className="space-y-3">
            {canManage && (
              <div className="relative flex flex-wrap gap-2">
                <button onClick={openEdit} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Edit profile</button>
                <button onClick={openVehicle} className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Assign vehicle</button>
                <button onClick={() => setMore(!more)} aria-expanded={more} className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">More</button>
                {more && (
                  <ul className="absolute right-0 top-full z-20 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg">
                    <li><button onClick={() => { setFErr(""); setForm({ text: "" }); setDlg("message"); setMore(false); }} className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50">Send message</button></li>
                    <li><button onClick={() => (p.account.active ? (setFErr(""), setDlg("deactivate"), setMore(false)) : run(() => api.post(`/drivers/${id}/active`, { active: true }), "Account activated."))} className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50">{p.account.active ? "Deactivate account" : "Activate account"}</button></li>
                  </ul>
                )}
              </div>
            )}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-200 p-3 text-sm">
              <div><dt className="text-slate-500">Status</dt><dd><DriverChip s={p.status} /></dd></div>
              <div><dt className="text-slate-500">Joined on</dt><dd className="font-medium">{fmtDate(p.joined) || "-"}</dd></div>
              <div><dt className="text-slate-500">Total trips</dt><dd className="font-medium">{p.performance.total_trips}</dd></div>
              <div><dt className="text-slate-500">Total deliveries</dt><dd className="font-medium">{p.performance.successful_deliveries}</dd></div>
            </dl>
          </div>
        </div>
      </Card>

      <DriverProfileView p={p} docPath={`/drivers/${id}/document`} onVerify={canManage ? (v) => run(() => api.post(`/drivers/${id}/verify`, { verified: v }), v ? "License marked as verified." : "Verification removed.") : null} />

      {dlg === "edit" && (
        <Dialog wide title="Edit driver profile" onClose={() => setDlg(null)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Full name<input className={field} value={form.full_name} onChange={set("full_name")} /></label>
            <label className="text-sm font-medium">Phone<input className={field} value={form.phone} onChange={set("phone")} /></label>
            <label className="text-sm font-medium sm:col-span-2">Address<input className={field} value={form.address} onChange={set("address")} /></label>
            <label className="text-sm font-medium sm:col-span-2">Emergency contact<input className={field} value={form.emergency_contact} onChange={set("emergency_contact")} /></label>
            <label className="text-sm font-medium">License number<input className={field} value={form.license_number} onChange={set("license_number")} /></label>
            <label className="text-sm font-medium">License type<input className={field} placeholder="for example Commercial (HMV)" value={form.license_type} onChange={set("license_type")} /></label>
            <label className="text-sm font-medium">Issue date<input type="date" className={field} value={form.license_issue_date} onChange={set("license_issue_date")} /></label>
            <label className="text-sm font-medium">Expiry date<input type="date" className={field} value={form.license_expiry} onChange={set("license_expiry")} /></label>
          </div>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{fErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={() => run(() => api.patch(`/drivers/${id}`, { ...form, license_issue_date: form.license_issue_date || null, license_expiry: form.license_expiry || null }).then(() => api.get(`/drivers/${id}`)), "Profile updated.")} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save</button>
          </div>
        </Dialog>
      )}
      {dlg === "vehicle" && (
        <Dialog title="Assign vehicle" onClose={() => setDlg(null)}>
          <p className="mb-3 text-sm text-slate-600">The usual vehicle is the default when scheduling trips. A trip can still use any free vehicle and driver.</p>
          <label className="block text-sm font-medium">Vehicle
            <select className={field} value={form.vehicle_id} onChange={set("vehicle_id")}>
              <option value="">No vehicle</option>
              {vehicles.map((v) => <option key={v.id} value={v.id} disabled={v.driver_id && v.driver_id !== p.id}>{v.registration_number}{v.driver_id && v.driver_id !== p.id ? ` (has ${v.driver_name})` : ""}</option>)}
            </select>
          </label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{fErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={() => run(() => api.post(`/drivers/${id}/assign-vehicle`, { vehicle_id: form.vehicle_id ? Number(form.vehicle_id) : null }), "Vehicle assignment updated.")} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save</button>
          </div>
        </Dialog>
      )}
      {dlg === "message" && (
        <Dialog title={`Message ${p.full_name}`} onClose={() => setDlg(null)}>
          <label className="block text-sm font-medium">Message (appears in the driver&apos;s notifications)<textarea className={field} rows={3} maxLength={300} value={form.text} onChange={set("text")} /></label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{fErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button disabled={!form.text?.trim()} onClick={() => run(() => api.post(`/drivers/${id}/message`, { text: form.text }), "Message sent.")} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Send</button>
          </div>
        </Dialog>
      )}
      {dlg === "deactivate" && (
        <Dialog title="Deactivate this account?" onClose={() => setDlg(null)}>
          <p className="text-sm text-slate-600">{p.full_name} will be signed out and will not be able to log in until you activate the account again. Their records are kept.</p>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{fErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDlg(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={() => run(() => api.post(`/drivers/${id}/active`, { active: false }), "Account deactivated.")} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">Deactivate</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default function DriverDetails() {
  return <AppShell active="drivers" title="Driver profile" subtitle="Personal details, license, vehicle, trip, status and performance.">{(me) => <Content me={me} />}</AppShell>;
}
