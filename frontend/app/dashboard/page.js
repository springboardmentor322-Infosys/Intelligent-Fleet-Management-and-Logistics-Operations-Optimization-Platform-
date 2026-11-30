"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import api from "../../lib/api";
import ManagerApprovals from "./ManagerApprovals";
import { Card, Dialog, errText, field } from "./ui";
import Analytics, { CountUp } from "./Analytics";
import LiveOps from "./LiveOps";
import NotificationBell from "../_components/NotificationBell";

const COLORS = { Active: "#16a34a", Idle: "#3b82f6", Maintenance: "#f59e0b" };
const ROLES = { administrator: "Administrator", fleet_manager: "Fleet Manager", dispatcher: "Dispatcher", driver: "Driver" };
const EMPTY = { registration_number: "", vehicle_type: "Truck", capacity_kg: "", fuel_type: "Diesel", status: "Idle", driver_id: "" };
const LATER = ["Trips & Routes", "Shipments", "Maintenance", "Analytics"];

function Stat({ label, value, tone, icon, accent }) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <span className={`absolute inset-x-0 top-0 h-1 ${accent}`} aria-hidden="true" />
      <div className="flex items-center gap-3">
        <div className={`grid h-12 w-12 place-items-center rounded-xl text-xl transition group-hover:scale-110 ${tone}`}>{icon}</div>
        <div><p className="text-sm text-slate-500">{label}</p><p className="text-3xl font-extrabold tracking-tight"><CountUp value={value} /></p></div>
      </div>
    </div>
  );
}

function Donut({ parts, total }) {
  const r = 42, C = 2 * Math.PI * r;
  let used = 0;
  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="12" />
        {parts.map((p) => {
          const len = total ? (p.value / total) * C : 0;
          const el = <circle key={p.label} cx="50" cy="50" r={r} fill="none" stroke={p.color} strokeWidth="12" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-used} />;
          used += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><p className="text-3xl font-bold">{total}</p><p className="text-xs text-slate-500">Total Vehicles</p></div></div>
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const [me, setMe] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [stats, setStats] = useState(null);
  const [f, setF] = useState({ q: "", status: "", type: "" });
  const [form, setForm] = useState(null);
  const [editId, setEditId] = useState(null);
  const [editReg, setEditReg] = useState(null);
  const [formErr, setFormErr] = useState("");
  const [delId, setDelId] = useState(null);
  const [pending, setPending] = useState(0);
  const [vErr, setVErr] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [dErr, setDErr] = useState("");
  const [dform, setDform] = useState(null);
  const [dfErr, setDfErr] = useState("");
  const [live, setLive] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);

  const load = useCallback(async () => {
    try {
      const params = { q: f.q || undefined, status: f.status || undefined, vehicle_type: f.type || undefined };
      const [v, d, s, l] = await Promise.all([api.get("/vehicles", { params }), api.get("/drivers"), api.get("/dashboard/stats"), api.get("/dashboard/live")]);
      setVehicles(v.data); setDrivers(d.data); setStats(s.data); setLive(l.data); setUpdatedAt(new Date());
    } catch {}
  }, [f]);

  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    api.get("/auth/me").then((r) => setMe(r.data)).catch(() => {});
  }, [router]);
  useEffect(() => { if (me) load(); }, [me, load]);
  const loadAccounts = useCallback(() => {
    if (me && (me.role === "administrator" || me.role === "fleet_manager")) api.get("/drivers/available-accounts").then((r) => setAccounts(r.data)).catch(() => {});
  }, [me]);
  useEffect(() => { loadAccounts(); }, [loadAccounts]);
  useEffect(() => { // keep the dashboard live: refresh every few seconds while the tab is visible
    if (!me) return;
    const i = setInterval(() => { if (!document.hidden) { load(); loadAccounts(); } }, 4000);
    return () => clearInterval(i);
  }, [me, load, loadAccounts]);

  if (!me || !stats) return (
    <div className="space-y-4 p-8" aria-busy="true" aria-label="Loading your fleet">
      <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200" />)}</div>
      <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
    </div>
  );

  const canEdit = me.role === "administrator" || me.role === "fleet_manager";
  const canFleet = me.role === "fleet_manager"; // vehicles are added, edited and removed by fleet managers only
  const signOut = async () => { await api.post("/auth/logout").catch(() => {}); localStorage.removeItem("token"); router.push("/login"); };
  const openForm = (v) => {
    setFormErr(""); setEditId(v ? v.id : null); setEditReg(v ? v.registration_number : null);
    setForm(v ? { registration_number: v.registration_number, vehicle_type: v.vehicle_type, capacity_kg: v.capacity_kg, fuel_type: v.fuel_type, status: v.status, driver_id: v.driver_id || "" } : EMPTY);
  };
  const save = async () => {
    setFormErr("");
    const body = { ...form, capacity_kg: Number(form.capacity_kg), driver_id: form.driver_id ? Number(form.driver_id) : null };
    try {
      if (editId) await api.patch(`/vehicles/${editId}`, body); else await api.post("/vehicles", body);
      setForm(null); load();
    } catch (e) { setFormErr(errText(e)); }
  };
  const remove = async (id) => {
    setVErr("");
    if (delId !== id) { setDelId(id); return; }
    try { await api.delete(`/vehicles/${id}`); } catch (e) { setVErr(errText(e)); }
    setDelId(null); load();
  };

  const linkAccount = async (driverId, userId) => {
    setDErr("");
    try { await api.patch(`/drivers/${driverId}/account`, { user_id: userId ? Number(userId) : null }); load(); loadAccounts(); }
    catch (e) { setDErr(errText(e)); }
  };
  const openDriver = (d) => {
    setDfErr("");
    setDform(d ? { id: d.id, full_name: d.full_name, license_number: d.license_number, license_expiry: d.license_expiry || "", user_id: "" }
              : { full_name: "", license_number: "", license_expiry: "", user_id: "" });
  };
  const saveDriver = async () => {
    setDfErr("");
    const body = { full_name: dform.full_name, license_number: dform.license_number, license_expiry: dform.license_expiry || null };
    try {
      if (dform.id) await api.patch(`/drivers/${dform.id}`, body);
      else await api.post("/drivers", { ...body, user_id: dform.user_id ? Number(dform.user_id) : null });
      setDform(null); load(); loadAccounts();
    } catch (e) { setDfErr(errText(e)); }
  };
  const st = (k) => stats.by_status[k] || 0;
  const parts = Object.keys(COLORS).map((k) => ({ label: k, value: st(k), color: COLORS[k] }));
  const types = Object.entries(stats.by_type);
  const maxType = Math.max(1, ...types.map(([, n]) => n));
  const free = drivers.filter((d) => !d.vehicle || d.vehicle === editReg);
  const today = new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const quick = me.role === "driver" ? [["/my-trips", "My trips"], ["/profile", "Profile"], ["/tracking", "Live tracking"]]
    : [["/tracking", "Live tracking"], ["/shipments", "Shipments"], ["/trips/new", "Schedule trip"], ["/drivers", "Drivers"]];

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto bg-[#0b1f3a] p-4 text-slate-200 md:flex">
        <p className="mb-6 px-2 text-2xl font-extrabold text-white">Fleet<span className="text-sky-400">Flow</span></p>
        <nav className="space-y-1 text-sm">
          <a href="#top" className="block rounded-lg bg-blue-600 px-3 py-2 font-medium text-white">Dashboard</a>
          <a href="#vehicles" className="block rounded-lg px-3 py-2 hover:bg-white/10">Vehicles</a>
          <a href={me.role === "driver" ? "#drivers" : "/drivers"} className="block rounded-lg px-3 py-2 hover:bg-white/10">Drivers</a>
          <p className="px-3 pb-1 pt-4 text-xs uppercase tracking-wide text-slate-500">Operations</p>
          <a href="/shipments" className="block rounded-lg px-3 py-2 hover:bg-white/10">Shipments</a>
          <a href="/trips" className="block rounded-lg px-3 py-2 hover:bg-white/10">Trips</a>
          <a href="/routes" className="block rounded-lg px-3 py-2 hover:bg-white/10">Route planner</a>
          {(me.role === "administrator" || me.role === "fleet_manager") && (
            <>
              <a href="/devices" className="block rounded-lg px-3 py-2 hover:bg-white/10">GPS devices</a>
              <p className="px-3 pb-1 pt-4 text-xs uppercase tracking-wide text-slate-500">Management</p>
              {[["/maintenance", "Maintenance"], ["/assignments", "Driver assignment"], ["/fuel", "Fuel management"], ["/analytics", "Operational analytics"], ["/fleet-performance", "Fleet performance"], ["/reports", "Reports"]].map(([href, label]) => (
                <a key={href} href={href} className="block rounded-lg px-3 py-2 hover:bg-white/10">{label}</a>
              ))}
            </>
          )}
          <a href="/notifications" className="block rounded-lg px-3 py-2 hover:bg-white/10">Notifications</a>
          <a href="/tracking" className="block rounded-lg px-3 py-2 hover:bg-white/10">Live tracking</a>
          {me.role === "driver" && <a href="/my-trips" className="block rounded-lg px-3 py-2 hover:bg-white/10">My trips</a>}
          <a href="/profile" className="block rounded-lg px-3 py-2 hover:bg-white/10">Profile</a>
          {me.role !== "driver" && <a href="/settings" className="block rounded-lg px-3 py-2 hover:bg-white/10">Settings</a>}
          {me.role === "administrator" && (
            <a href="#approvals" className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-white/10">
              Manager approvals
              {pending > 0 && <span className="rounded-full bg-amber-400 px-2 text-xs font-bold text-slate-900">{pending}</span>}
            </a>
          )}
          {/*
          <p className="px-3 pb-1 pt-4 text-xs uppercase tracking-wide text-slate-500">Later milestones</p>
          {LATER.map((n) => <span key={n} className="block cursor-not-allowed px-3 py-2 text-slate-500" title="Not part of Milestone 1">{n}</span>)}
          */}
        </nav>
        <div className="mt-auto rounded-lg bg-white/5 p-3 text-sm">
          <a href="/profile" className="block font-medium text-white hover:underline">{me.full_name}</a>
          <p className="text-slate-400">{ROLES[me.role]}</p>
          <button onClick={signOut} className="mt-2 text-sky-300 hover:underline">Sign out</button>
        </div>
      </aside>

      <main id="top" className="min-w-0 flex-1 space-y-5 p-5 md:p-7">
        <div className="relative rounded-2xl bg-gradient-to-r from-[#0b1f3a] via-blue-700 to-sky-500 p-6 text-white shadow-lg">
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl" aria-hidden="true">
            <div className="absolute -right-12 -top-12 h-52 w-52 rounded-full bg-white/10" />
            <div className="absolute -bottom-16 right-40 h-40 w-40 rounded-full bg-white/5" />
          </div>
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm text-sky-100"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-green-400" />Live{updatedAt ? `, updated ${updatedAt.toLocaleTimeString()}` : ""}</p>
              <h1 className="mt-1 text-3xl font-extrabold">Welcome back, {me.full_name.split(" ")[0]}!</h1>
              <p className="text-sky-100">Monitor and manage your fleet operations from one place.</p>
              <div className="mt-4 flex flex-wrap gap-2 text-sm">
                {quick.map(([href, label]) => <a key={href} href={href} className="rounded-lg bg-white/15 px-3 py-1.5 font-medium transition hover:bg-white/25">{label}</a>)}
              </div>
            </div>
            <div className="flex items-center gap-3 text-slate-900"><NotificationBell /><span className="rounded-lg bg-white/90 px-3 py-2 text-sm">{today}</span></div>
          </div>
        </div>
        {!canEdit && <p className="rounded-lg border-l-4 border-amber-400 bg-amber-50 px-4 py-2 text-sm">Your role has view-only access to fleet data.</p>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Total Fleet" value={stats.total} tone="bg-blue-100 text-blue-600" accent="bg-blue-500" icon="▣" />
          <Stat label="Active Vehicles" value={st("Active")} tone="bg-green-100 text-green-600" accent="bg-green-500" icon="✓" />
          <Stat label="In Maintenance" value={st("Maintenance")} tone="bg-amber-100 text-amber-600" accent="bg-amber-500" icon="⚙" />
          <Stat label="Unassigned Drivers" value={stats.unassigned_drivers} tone="bg-purple-100 text-purple-600" accent="bg-purple-500" icon="☺" />
        </div>

        <LiveOps live={live} />

        {me.role !== "driver" && <Analytics />}

        <div className="grid gap-5 lg:grid-cols-3">
          <Card title="Fleet Status">
            <div className="flex items-center gap-5">
              <Donut parts={parts} total={stats.total} />
              <ul className="space-y-2 text-sm">
                {parts.map((p) => (
                  <li key={p.label} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: p.color }} />{p.label}<b className="ml-auto pl-4">{p.value}</b></li>
                ))}
              </ul>
            </div>
          </Card>
          <Card title="Vehicle Types">
            <div className="flex h-40 items-end gap-4">
              {types.map(([t, n]) => (
                <div key={t} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <b className="text-sm">{n}</b>
                  <div className="w-full rounded-t bg-blue-500" style={{ height: `${(n / maxType) * 100}px` }} />
                  <span className="text-xs text-slate-500">{t}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title={`Drivers (${stats.total_drivers})`} id="drivers">
            {canEdit && (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <button onClick={() => openDriver(null)} className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700">Add driver</button>
                {accounts.length > 0 && <span className="text-amber-700">{accounts.length} driver login(s) are not linked to a driver record yet.</span>}
              </div>
            )}
            {dErr && <p role="alert" className="mb-2 rounded bg-red-50 px-2 py-1 text-sm text-red-700">{dErr}</p>}
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto text-sm">
              {drivers.map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2">
                  <span>
                    {me.role !== "driver" ? <a href={`/drivers/${d.id}`} className="font-medium text-blue-700 hover:underline">{d.full_name}</a> : <b className="font-medium">{d.full_name}</b>}<br /><span className="text-xs text-slate-500">License {d.license_number}{d.license_expiry ? `, expires ${d.license_expiry}` : ""}</span>{canEdit && <button onClick={() => openDriver(d)} className="ml-2 text-xs text-blue-600 hover:underline">Edit</button>}
                    {canEdit && !(d.has_login && !d.user_id) && (
                      <><br /><select aria-label={`Login account for ${d.full_name}`} className="mt-1 max-w-44 rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
                        value={d.user_id || ""} onChange={(e) => linkAccount(d.id, e.target.value)}>
                        <option value="">No login linked</option>
                        {d.user_id && <option value={d.user_id}>{d.account}</option>}
                        {accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}
                      </select></>
                    )}
                  </span>
                  <span className="flex flex-col items-end gap-1"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${d.vehicle ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"}`}>{d.vehicle || "Unassigned"}</span>{d.off_duty && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-medium text-white">Off duty</span>}{d.active === false && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Deactivated</span>}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card title="Vehicles" id="vehicles">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="min-w-48 flex-1 text-sm font-medium">Search<input className={field} placeholder="Registration or driver" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
            <label className="text-sm font-medium">Status
              <select className={field} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option><option>Active</option><option>Idle</option><option>Maintenance</option></select>
            </label>
            <label className="text-sm font-medium">Type
              <select className={field} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">All</option><option>Truck</option><option>Van</option><option>Pickup</option><option>Trailer</option></select>
            </label>
            {canFleet && <button onClick={() => openForm(null)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Add vehicle</button>}
            {me.role === "administrator" && <span className="self-center text-xs text-slate-500">Vehicles are managed by Fleet Managers.</span>}
          </div>
          {vErr && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{vErr}</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-slate-500"><tr>{["Registration", "Type", "Capacity", "Fuel", "Driver", "Status"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}{canFleet && <th className="px-3 py-2 font-medium">Actions</th>}</tr></thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-medium">{v.registration_number}</td><td className="px-3 py-2">{v.vehicle_type}</td>
                    <td className="px-3 py-2">{v.capacity_kg.toLocaleString()} kg</td><td className="px-3 py-2">{v.fuel_type}</td>
                    <td className="px-3 py-2">{v.driver_name || <span className="text-slate-400">Unassigned</span>}</td>
                    <td className="px-3 py-2"><span className="rounded-full border px-2.5 py-0.5 text-xs font-semibold" style={{ color: COLORS[v.status], borderColor: COLORS[v.status] }}>{v.status}</span></td>
                    {canFleet && (
                      <td className="space-x-2 px-3 py-2">
                        <button onClick={() => openForm(v)} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Edit</button>
                        <button onClick={() => remove(v.id)} className="rounded border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50">{delId === v.id ? "Confirm delete" : "Delete"}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {vehicles.length === 0 && <p className="py-8 text-center text-slate-500">No vehicles match these filters.</p>}
          </div>
        </Card>

        {me.role === "administrator" && <ManagerApprovals onCounts={(c) => setPending(c.pending)} />}
      </main>

      {form && (
        <div className="fixed inset-0 z-10 grid place-items-center overflow-auto bg-black/50 p-4" onKeyDown={(e) => e.key === "Escape" && setForm(null)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-xl font-bold">{editId ? "Edit vehicle" : "Add vehicle"}</h2>
            <div className="space-y-3">
              <label className="block text-sm font-medium">Registration number<input autoFocus className={field} value={form.registration_number} onChange={(e) => setForm({ ...form, registration_number: e.target.value })} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-medium">Type<select className={field} value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}><option>Truck</option><option>Van</option><option>Pickup</option><option>Trailer</option></select></label>
                <label className="text-sm font-medium">Capacity (kg)<input type="number" min="1" className={field} value={form.capacity_kg} onChange={(e) => setForm({ ...form, capacity_kg: e.target.value })} /></label>
                <label className="text-sm font-medium">Fuel<select className={field} value={form.fuel_type} onChange={(e) => setForm({ ...form, fuel_type: e.target.value })}><option>Diesel</option><option>Petrol</option><option>Electric</option><option>CNG</option></select></label>
                <label className="text-sm font-medium">Status<select className={field} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Active</option><option>Idle</option><option>Maintenance</option></select></label>
              </div>
              <label className="block text-sm font-medium">Assigned driver
                <select className={field} value={form.driver_id} onChange={(e) => setForm({ ...form, driver_id: e.target.value })}>
                  <option value="">Unassigned</option>{free.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                </select>
              </label>
              <p role="alert" className="min-h-5 text-sm text-red-600">{formErr}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setForm(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save vehicle</button>
            </div>
          </div>
        </div>
      )}
      {dform && (
        <Dialog title={dform.id ? "Edit driver" : "Add driver"} onClose={() => setDform(null)}>
          {!dform.id && (
            <label className="block text-sm font-medium">Link a login (optional)
              <select className={field} value={dform.user_id} onChange={(e) => { const a = accounts.find((x) => String(x.id) === e.target.value); setDform({ ...dform, user_id: e.target.value, full_name: a && !dform.full_name ? a.full_name : dform.full_name }); }}>
                <option value="">No login</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}
              </select>
            </label>
          )}
          <label className="mt-3 block text-sm font-medium">Full name<input className={field} value={dform.full_name} onChange={(e) => setDform({ ...dform, full_name: e.target.value })} /></label>
          <label className="mt-3 block text-sm font-medium">License number<input className={field} value={dform.license_number} onChange={(e) => setDform({ ...dform, license_number: e.target.value })} /></label>
          <label className="mt-3 block text-sm font-medium">License expiry (optional)<input type="date" className={field} value={dform.license_expiry} onChange={(e) => setDform({ ...dform, license_expiry: e.target.value })} /></label>
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{dfErr}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDform(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button onClick={saveDriver} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save driver</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
