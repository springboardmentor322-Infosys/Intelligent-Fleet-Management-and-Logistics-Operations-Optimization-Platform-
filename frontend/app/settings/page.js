"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, errText, field, fmtDT } from "../dashboard/ui";

const START = [["/dashboard", "Dashboard"], ["/shipments", "Shipments"], ["/trips", "Trips"], ["/tracking", "Live tracking"]];
const NOTIFY = [
  ["shipment", "Shipment alerts", "Tell me when a shipment is delayed or delivered.", ["administrator", "fleet_manager", "dispatcher"]],
  ["arrival", "Vehicle arrivals", "Tell me when a vehicle reaches its destination, so delivery can be confirmed.", ["administrator", "fleet_manager", "dispatcher"]],
  ["maintenance", "Maintenance alerts", "Tell me when a service is coming up or overdue.", ["administrator", "fleet_manager"]],
];

function Toggle({ on, onChange, label, hint }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-slate-200 p-3">
      <span><b className="block text-sm">{label}</b><span className="text-sm text-slate-500">{hint}</span></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-blue-600" aria-label={label} />
    </label>
  );
}

function Content({ me }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(null);
  const [sys, setSys] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pw, setPw] = useState({ current: "", next: "", again: "" });
  const [pwErr, setPwErr] = useState("");

  const load = useCallback(() => api.get("/auth/profile").then((r) => setPrefs(r.data.prefs)).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); if (me.role === "administrator") api.get("/settings/system").then((r) => setSys(r.data)).catch(() => {}); }, [load, me.role]);

  const save = async (body, ok) => {
    setError(""); setNotice("");
    try { const { data } = await api.patch("/auth/preferences", body); setPrefs(data); setNotice(ok); } catch (e) { setError(errText(e)); }
  };
  const changePassword = async () => {
    setPwErr("");
    if (pw.next.length < 8) { setPwErr("The new password must be at least 8 characters."); return; }
    if (pw.next !== pw.again) { setPwErr("The new passwords do not match."); return; }
    try { await api.post("/auth/change-password", { current_password: pw.current, new_password: pw.next }); setPw({ current: "", next: "", again: "" }); setNotice("Password changed."); }
    catch (e) { setPwErr(errText(e)); }
  };
  const signOut = async () => { await api.post("/auth/logout").catch(() => {}); localStorage.removeItem("token"); router.push("/login"); };

  if (!prefs) return <p className="text-slate-500">{error || "Loading..."}</p>;
  return (
    <div className="max-w-3xl space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Card title="Notifications">
        <p className="mb-3 text-sm text-slate-600">Choose which alerts appear in your notification bell. Messages sent to you directly always arrive.</p>
        <div className="space-y-2">
          {NOTIFY.filter(([, , , roles]) => roles.includes(me.role)).map(([key, label, hint]) => (
            <Toggle key={key} on={prefs.notify[key]} label={label} hint={hint} onChange={(v) => save({ notify: { [key]: v } }, `${label} turned ${v ? "on" : "off"}.`)} />
          ))}
        </div>
      </Card>

      <Card title="Start page">
        <label className="block max-w-xs text-sm font-medium">Open this page after I sign in
          <select className={field} value={prefs.start_page || "/dashboard"} onChange={(e) => save({ start_page: e.target.value }, "Start page saved.")}>{START.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
      </Card>

      <Card title="Change password">
        <div className="grid max-w-sm gap-3">
          <label className="text-sm font-medium">Current password<input type="password" autoComplete="current-password" className={field} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label className="text-sm font-medium">New password (8 or more characters)<input type="password" autoComplete="new-password" className={field} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
          <label className="text-sm font-medium">Repeat new password<input type="password" autoComplete="new-password" className={field} value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></label>
          <p role="alert" className="min-h-5 text-sm text-red-600">{pwErr}</p>
          <button onClick={changePassword} disabled={!pw.current || !pw.next} className="w-fit rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Change password</button>
        </div>
      </Card>

      <Card title="Account">
        <div className="flex flex-wrap items-center gap-3">
          <a href="/profile" className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Edit my profile</a>
          <button onClick={signOut} className="rounded-lg border border-red-300 px-4 py-2 text-sm text-red-600 hover:bg-red-50">Sign out</button>
        </div>
      </Card>

      {sys && (
        <Card title="System information (administrators only)">
          <p className="mb-3 text-sm text-slate-600">These rules apply to everyone. They are set by the server&apos;s configuration, so they are shown here but cannot be changed from this page.</p>
          <dl className="mb-4">{sys.rules.map((r) => <div key={r.label} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1.5 text-sm"><dt className="text-slate-500">{r.label}</dt><dd className="font-medium">{r.value} <span className="font-normal text-slate-400">({r.how})</span></dd></div>)}</dl>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><p className="mb-1 text-sm font-semibold">Connected services</p>
              <ul className="space-y-1 text-sm">{[["Redis (sessions and background jobs)", sys.services.redis], ["Traccar tracker feed", sys.services.traccar], ["OpenRouteService roads", sys.services.openrouteservice]].map(([k, v]) => <li key={k} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${v ? "bg-green-500" : "bg-slate-300"}`} />{k}: {v ? "on" : "off"}</li>)}</ul></div>
            <div><p className="mb-1 text-sm font-semibold">Accounts by role</p>
              <ul className="space-y-1 text-sm">{Object.entries(sys.users).map(([r, n]) => <li key={r} className="flex justify-between"><span className="capitalize">{r.replace("_", " ")}</span><b>{n}</b></li>)}</ul></div>
          </div>
          <p className="mt-3 text-xs text-slate-500">{sys.last_analytics_snapshot ? `The background analytics job last ran on ${fmtDT(sys.last_analytics_snapshot)}.` : "The background analytics job has not run yet."}</p>
        </Card>
      )}
    </div>
  );
}

export default function Settings() {
  return <AppShell active="settings" title="Settings" subtitle="Notifications, start page, password and system information.">{(me) => <Content me={me} />}</AppShell>;
}
