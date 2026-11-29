"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import DriverProfileView from "../_components/DriverProfileView";
import StaffProfile from "../_components/StaffProfile";
import { readDocument, resizeImage } from "../_components/imageTools";
import { Card, DriverChip, errText, field } from "../dashboard/ui";

function Complete({ onDone }) {
  const [f, setF] = useState({ license_number: "", license_expiry: "" });
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    try { await api.post("/auth/driver-profile", { license_number: f.license_number, license_expiry: f.license_expiry || undefined }); onDone(); } catch (e) { setErr(errText(e)); }
  };
  return (
    <Card title="Complete your driver profile">
      <p className="mb-3 text-sm text-slate-600">Enter your license number to create your driver profile. You can add the rest afterwards.</p>
      <label className="block max-w-sm text-sm font-medium">Driving license number<input className={field} value={f.license_number} onChange={(e) => setF({ ...f, license_number: e.target.value })} /></label>
      <label className="mt-3 block max-w-sm text-sm font-medium">License expiry (optional)<input type="date" className={field} value={f.license_expiry} onChange={(e) => setF({ ...f, license_expiry: e.target.value })} /></label>
      <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{err}</p>
      <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save profile</button>
    </Card>
  );
}

function Content() {
  const [p, setP] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [edit, setEdit] = useState(null);
  const [eErr, setEErr] = useState("");
  const photoInput = useRef(null);
  const docInput = useRef(null);

  const load = useCallback(() => api.get("/me/driver").then((r) => setP(r.data)).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden && !edit) load(); }, 8000); return () => clearInterval(i); }, [load, edit]);

  const patch = async (body, ok) => {
    setError(""); setNotice("");
    try { const { data } = await api.patch("/me/driver", body); setP(data); if (ok) setNotice(ok); return true; }
    catch (e) { setError(errText(e)); return false; }
  };
  const onPhoto = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    try { await patch({ photo: await resizeImage(file) }, "Photo updated."); } catch (x) { setError(x.message); }
  };
  const onDoc = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    try { await patch({ license_doc: await readDocument(file) }, "License document uploaded. An administrator will verify it."); } catch (x) { setError(x.message); }
  };
  const openEdit = () => { setEErr(""); setEdit({ full_name: p.full_name, phone: p.phone || "", address: p.address || "", emergency_contact: p.emergency_contact || "", license_number: p.license.number, license_type: p.license.type || "", license_issue_date: p.license.issue_date || "", license_expiry: p.license.expiry_date || "" }); };
  const save = async () => {
    setEErr("");
    try {
      const body = { ...edit, license_issue_date: edit.license_issue_date || null, license_expiry: edit.license_expiry || null };
      const { data } = await api.patch("/me/driver", body); setP(data); setEdit(null); setNotice("Profile updated.");
    } catch (e) { setEErr(errText(e)); }
  };

  if (!p) return <p className="text-slate-500">{error || "Loading..."}</p>;
  if (!p.linked) return <Complete onDone={load} />;
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });
  const onTrip = Boolean(p.trip);
  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Card title="My profile">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex flex-col items-center gap-2">
            {p.photo ? <img src={p.photo} alt="Your profile" className="h-28 w-28 rounded-full object-cover" /> : <div className="grid h-28 w-28 place-items-center rounded-full bg-slate-100 text-slate-300" aria-label="No photo yet"><svg viewBox="0 0 24 24" className="h-16 w-16" fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" /></svg></div>}
            <div className="flex gap-2 text-xs">
              <button onClick={() => photoInput.current?.click()} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">{p.has_photo ? "Change photo" : "Add photo"}</button>
              {p.has_photo && <button onClick={() => patch({ photo: "" }, "Photo removed.")} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Remove</button>}
            </div>
            <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onPhoto} aria-label="Choose a photo" />
          </div>
          <div className="min-w-60 flex-1">
            <h2 className="text-2xl font-bold">{p.full_name}</h2>
            <p className="text-slate-500">Driver ID: {p.code}</p>
            <div className="mt-2"><DriverChip s={p.status} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={openEdit} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Edit my details</button>
            <button onClick={() => docInput.current?.click()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">{p.license.has_document ? "Replace license document" : "Upload license document"}</button>
            <button onClick={() => patch({ off_duty: !p.off_duty }, p.off_duty ? "You are available again." : "You are now off duty.")} disabled={onTrip}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50" title={onTrip ? "Finish your trip first" : undefined}>{p.off_duty ? "Go available" : "Go off duty"}</button>
            <input ref={docInput} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={onDoc} aria-label="Choose a license document" />
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">Only you can edit these details. Your license document must be under 1 MB. Changing license details or the document means an administrator has to verify them again.</p>
      </Card>

      <DriverProfileView p={p} docPath="/me/driver/document" onVerify={null} />

      {edit && (
        <div className="fixed inset-0 z-20 grid place-items-center overflow-auto bg-black/50 p-4" onKeyDown={(e) => e.key === "Escape" && setEdit(null)}>
          <div role="dialog" aria-modal="true" aria-label="Edit my details" className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-xl font-bold">Edit my details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Full name<input className={field} value={edit.full_name} onChange={set("full_name")} /></label>
              <label className="text-sm font-medium">Phone number<input className={field} value={edit.phone} onChange={set("phone")} /></label>
              <label className="text-sm font-medium sm:col-span-2">Address<input className={field} value={edit.address} onChange={set("address")} /></label>
              <label className="text-sm font-medium sm:col-span-2">Emergency contact (name and phone)<input className={field} value={edit.emergency_contact} onChange={set("emergency_contact")} /></label>
              <label className="text-sm font-medium">License number<input className={field} value={edit.license_number} onChange={set("license_number")} /></label>
              <label className="text-sm font-medium">License type<input className={field} placeholder="for example Commercial (HMV)" value={edit.license_type} onChange={set("license_type")} /></label>
              <label className="text-sm font-medium">License issue date<input type="date" className={field} value={edit.license_issue_date} onChange={set("license_issue_date")} /></label>
              <label className="text-sm font-medium">License expiry date<input type="date" className={field} value={edit.license_expiry} onChange={set("license_expiry")} /></label>
            </div>
            <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{eErr}</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save changes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Profile() {
  return <AppShell active="profile" title="Profile" subtitle="View and update your own details.">{(me) => (me.role === "driver" ? <Content /> : <StaffProfile />)}</AppShell>;
}
