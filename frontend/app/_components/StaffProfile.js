"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import { Card, Dialog, errText, field, fmtDate } from "../dashboard/ui";
import { resizeImage } from "./imageTools";

const ROLE = { administrator: "Administrator", fleet_manager: "Fleet Manager", dispatcher: "Dispatcher" };
const CAN = {
  administrator: ["Approve manager sign-ups", "Manage drivers, driver logins and GPS trackers", "Assign drivers and vehicles to trips", "Open maintenance, fuel, analytics and reports"],
  fleet_manager: ["Add, edit and remove vehicles", "Manage drivers, GPS trackers and driver assignments", "Schedule maintenance and record fuel", "Open analytics and reports"],
  dispatcher: ["Create shipments and schedule trips", "Re-route trips and confirm deliveries", "Message drivers and watch the live map", "See drivers and vehicle availability"],
};
const Row = ({ k, children }) => <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{children}</dd></div>;

// Profile page for administrators, fleet managers and dispatchers.
export default function StaffProfile() {
  const [p, setP] = useState(null);
  const [edit, setEdit] = useState(null);
  const [eErr, setEErr] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const photoInput = useRef(null);
  const load = useCallback(() => api.get("/auth/profile").then((r) => setP(r.data)).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); }, [load]);

  const patch = async (body, ok) => {
    setError(""); setNotice("");
    try { const { data } = await api.patch("/auth/me", body); setP(data); if (ok) setNotice(ok); return true; } catch (e) { setError(errText(e)); return false; }
  };
  const onPhoto = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    try { await patch({ photo: await resizeImage(file) }, "Photo updated."); } catch (x) { setError(x.message); }
  };
  const save = async () => {
    setEErr("");
    try { const { data } = await api.patch("/auth/me", { full_name: edit.full_name, phone: edit.phone }); setP(data); setEdit(null); setNotice("Profile updated."); } catch (e) { setEErr(errText(e)); }
  };

  if (!p) return <p className="text-slate-500">{error || "Loading..."}</p>;
  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <Card title="My profile">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex flex-col items-center gap-2">
            {p.photo ? <img src={p.photo} alt="Your profile" className="h-28 w-28 rounded-full object-cover" /> : <div className="grid h-28 w-28 place-items-center rounded-full bg-slate-100 text-slate-300" aria-label="No photo yet"><svg viewBox="0 0 24 24" className="h-16 w-16" fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" /></svg></div>}
            <div className="flex gap-2 text-xs">
              <button onClick={() => photoInput.current?.click()} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">{p.photo ? "Change photo" : "Add photo"}</button>
              {p.photo && <button onClick={() => patch({ photo: "" }, "Photo removed.")} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Remove</button>}
            </div>
            <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onPhoto} aria-label="Choose a photo" />
          </div>
          <div className="min-w-60 flex-1">
            <h2 className="text-2xl font-bold">{p.full_name}</h2>
            <p className="mt-1"><span className="rounded-full bg-blue-100 px-3 py-0.5 text-sm font-semibold text-blue-700">{ROLE[p.role] || p.role}</span></p>
            <p className="mt-2 text-sm text-slate-600">{p.email}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { setEErr(""); setEdit({ full_name: p.full_name, phone: p.phone || "" }); }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Edit profile</button>
            <a href="/settings" className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Settings and password</a>
          </div>
        </div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Account details">
          <dl>
            <Row k="Full name">{p.full_name}</Row><Row k="Email (your login)">{p.email}</Row>
            <Row k="Phone number">{p.phone || <span className="font-normal text-slate-400">Not provided yet</span>}</Row>
            <Row k="Role">{ROLE[p.role] || p.role}</Row><Row k="Member since">{fmtDate(p.joined) || "-"}</Row>
            <Row k="Account status"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.is_active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{p.is_active ? "Active" : "Deactivated"}</span></Row>
          </dl>
          <p className="mt-3 text-xs text-slate-500">Your email and role are set by an administrator and cannot be changed here.</p>
        </Card>
        <Card title={`What a ${ROLE[p.role] || "user"} can do`}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">{(CAN[p.role] || []).map((x) => <li key={x}>{x}</li>)}</ul>
        </Card>
      </div>
      {edit && (
        <Dialog title="Edit profile" onClose={() => setEdit(null)}>
          <label className="block text-sm font-medium">Full name<input className={field} value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></label>
          <label className="mt-3 block text-sm font-medium">Phone number<input className={field} placeholder="for example +91 98765 43210" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{eErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
