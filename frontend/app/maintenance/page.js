"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import MaintenanceAlerts from "../_components/MaintenanceAlerts";
import { Card, Dialog, Drawer, errText, field, fmtDate, inr, MChip, Pager } from "../dashboard/ui";

const AVAIL = { Available: "bg-green-100 text-green-700", "On a trip": "bg-blue-100 text-blue-700", "Under maintenance": "bg-amber-100 text-amber-800" };
const NEXT = { Scheduled: ["In Progress", "Cancelled"], "In Progress": ["Completed", "Cancelled"] };
const todayIso = () => new Date().toISOString().slice(0, 10);

function Tile({ label, value, tone, onClick }) {
  const body = <><p className="text-sm text-slate-600">{label}</p><p className="text-4xl font-extrabold">{value}</p></>;
  return onClick
    ? <button onClick={onClick} title="Open the alerts" className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${tone}`}>{body}</button>
    : <div className={`rounded-2xl border p-4 shadow-sm ${tone}`}>{body}</div>;
}

function Content() {
  const [tab, setTab] = useState("records");
  const [alertSub, setAlertSub] = useState("Overdue");
  const [alertCount, setAlertCount] = useState(0);
  const [sum, setSum] = useState(null);
  const [meta, setMeta] = useState({ categories: [], centres: [] });
  const [vehicles, setVehicles] = useState([]);
  const [recs, setRecs] = useState({ items: [], total: 0 });
  const [f, setF] = useState({ status: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(null); // schedule form
  const [view, setView] = useState(null);
  const [st, setSt] = useState(null); // status dialog
  const [hist, setHist] = useState({ vid: "", data: null });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const params = { page, page_size: 10, status: f.status || undefined, from: f.from || undefined, to: f.to || undefined };
      const [s, r, v, a] = await Promise.all([api.get("/maintenance/summary"), api.get("/maintenance", { params }), api.get("/maintenance/vehicles"), api.get("/maintenance/alerts", { params: { status: "Open" } })]);
      setSum(s.data); setRecs(r.data); setVehicles(v.data); setAlertCount(a.data.counts.upcoming + a.data.counts.overdue);
    } catch (e) { setError(errText(e)); }
  }, [page, f]);
  useEffect(() => { api.get("/maintenance/meta").then((r) => setMeta(r.data)).catch(() => {}); }, []);
  useEffect(() => { // links from notifications open straight on a tab, for example /maintenance?tab=alerts
    const t = new URLSearchParams(window.location.search).get("tab");
    if (["records", "vehicles", "alerts", "history"].includes(t)) setTab(t);
  }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden && !drawer && !st) load(); }, 8000); return () => clearInterval(i); }, [load, drawer, st]);

  const openHistory = async (vid) => {
    setTab("history"); setHist({ vid: String(vid), data: null });
    if (vid) try { setHist({ vid: String(vid), data: (await api.get(`/maintenance/vehicle/${vid}/history`)).data }); } catch (e) { setError(errText(e)); }
  };
  const confirmOperational = async (v) => {
    setError("");
    try { await api.post(`/maintenance/vehicles/${v.id}/confirm-operational`); setNotice(`${v.registration_number} is back in service.`); load(); } catch (e) { setError(errText(e)); }
  };

  const openAlerts = (sub) => { setAlertSub(sub); setTab("alerts"); };

  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {sum && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Total vehicles" value={sum.total_vehicles} tone="border-blue-200 bg-blue-50" />
          <Tile label="Under maintenance" value={sum.under_maintenance} tone="border-green-200 bg-green-50" />
          <Tile label="Upcoming maintenance" value={sum.upcoming} tone="border-amber-200 bg-amber-50" onClick={() => openAlerts("Upcoming")} />
          <Tile label="Overdue maintenance" value={sum.overdue} tone="border-red-200 bg-red-50" onClick={() => openAlerts("Overdue")} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        {[["records", "Maintenance records"], ["vehicles", "Vehicle list"], ["alerts", "Alerts"], ["history", "Maintenance history"]].map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{label}{k === "alerts" && alertCount > 0 && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{alertCount}</span>}</button>
        ))}
        <button onClick={() => setDrawer({ vehicle_id: "", category: "", description: "", scheduled_date: todayIso(), service_centre: "", estimated_cost: "" })} className="mb-1 ml-auto rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Schedule maintenance</button>
      </div>

      {tab === "records" && (
        <Card title="Maintenance records">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">Status
              <select className={field} value={f.status} onChange={(e) => { setPage(1); setF({ ...f, status: e.target.value }); }}>
                <option value="">All status</option>{["Scheduled", "In Progress", "Completed", "Cancelled", "Overdue"].map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">From<input type="date" className={field} value={f.from} onChange={(e) => { setPage(1); setF({ ...f, from: e.target.value }); }} /></label>
            <label className="text-sm font-medium">To<input type="date" className={field} value={f.to} onChange={(e) => { setPage(1); setF({ ...f, to: e.target.value }); }} /></label>
            {(f.status || f.from || f.to) && <button onClick={() => { setPage(1); setF({ status: "", from: "", to: "" }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Clear</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-slate-500"><tr>{["#", "Vehicle no.", "Maintenance type", "Scheduled date", "Estimated cost", "Status", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {recs.items.map((r, i) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">{(page - 1) * 10 + i + 1}</td><td className="px-3 py-2 font-medium">{r.vehicle}</td><td className="px-3 py-2">{r.category}</td>
                    <td className="px-3 py-2">{fmtDate(r.scheduled_date)}</td><td className="px-3 py-2">{inr(r.estimated_cost)}</td>
                    <td className="px-3 py-2"><MChip s={r.overdue ? "Overdue" : r.status} /></td>
                    <td className="space-x-2 whitespace-nowrap px-3 py-2">
                      <button onClick={() => setView(r)} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">View</button>
                      {NEXT[r.status] && <button onClick={() => setSt({ rec: r, next: null, form: { actual_cost: r.estimated_cost, repair_description: "", replaced_parts: "", completed_on: todayIso(), confirm_operational: true }, err: "" })} className="rounded border border-blue-400 px-2 py-1 text-blue-700 hover:bg-blue-50">Update status</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {recs.items.length === 0 && <p className="py-8 text-center text-slate-500">No maintenance records match. Use &quot;Schedule maintenance&quot; to add one.</p>}
          </div>
          <Pager page={page} pageSize={10} total={recs.total} onPage={setPage} />
        </Card>
      )}

      {tab === "vehicles" && (
        <Card title="Registered vehicles">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-slate-500"><tr>{["Vehicle no.", "Type", "Availability", "Next maintenance", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-medium">{v.registration_number}</td><td className="px-3 py-2">{v.vehicle_type}</td>
                    <td className="px-3 py-2"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${AVAIL[v.availability]}`}>{v.availability}</span></td>
                    <td className="px-3 py-2">{v.next_maintenance || <span className="text-slate-400">None scheduled</span>}</td>
                    <td className="space-x-2 whitespace-nowrap px-3 py-2">
                      <button onClick={() => setDrawer({ vehicle_id: String(v.id), category: "", description: "", scheduled_date: todayIso(), service_centre: "", estimated_cost: "" })} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Schedule</button>
                      <button onClick={() => openHistory(v.id)} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">History</button>
                      {v.needs_confirmation && <button onClick={() => confirmOperational(v)} className="rounded border border-green-600 px-2 py-1 text-green-700 hover:bg-green-50">Confirm operational</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">A vehicle under maintenance cannot be given new trips until its service is completed and it is confirmed operational.</p>
        </Card>
      )}

      {tab === "alerts" && (
        <Card title="Maintenance alerts"><MaintenanceAlerts key={alertSub} initial={alertSub} onChange={load} onOpenRecords={() => setTab("records")} /></Card>
      )}

      {tab === "history" && (
        <Card title="Service history">
          <label className="mb-4 block max-w-xs text-sm font-medium">Vehicle
            <select className={field} value={hist.vid} onChange={(e) => openHistory(e.target.value)}>
              <option value="">Select a vehicle</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
            </select>
          </label>
          {!hist.data && <p className="text-sm text-slate-500">Choose a vehicle to see its completed services.</p>}
          {hist.data && (
            <>
              <p className="mb-3 text-sm">{hist.data.vehicle}: {hist.data.records.length} completed service(s), total expense <b>{inr(hist.data.total_expense)}</b></p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-slate-500"><tr>{["Service date", "Category", "Repair description", "Parts replaced", "Service centre", "Cost"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {hist.data.records.map((r) => (
                      <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-2">{fmtDate(r.completed_on)}</td><td className="px-3 py-2">{r.category}</td><td className="px-3 py-2">{r.repair_description}</td>
                        <td className="px-3 py-2">{r.replaced_parts || "-"}</td><td className="px-3 py-2">{r.service_centre}</td><td className="px-3 py-2">{inr(r.actual_cost)}</td></tr>
                    ))}
                  </tbody>
                </table>
                {hist.data.records.length === 0 && <p className="py-6 text-center text-slate-500">No completed services yet.</p>}
              </div>
            </>
          )}
        </Card>
      )}

      {drawer && <ScheduleDrawer init={drawer} vehicles={vehicles} meta={meta} onClose={() => setDrawer(null)} onDone={() => { setDrawer(null); setNotice("Maintenance scheduled."); load(); }} />}

      {view && (
        <Dialog title={`${view.vehicle}: ${view.category}`} onClose={() => setView(null)}>
          <dl className="space-y-1.5 text-sm">
            {[["Status", <MChip key="s" s={view.overdue ? "Overdue" : view.status} />], ["Scheduled", fmtDate(view.scheduled_date)], ["Service centre", view.service_centre], ["Description", view.description], ["Estimated cost", inr(view.estimated_cost)],
              ["Started", fmtDate(view.started_on) || "-"], ["Completed", fmtDate(view.completed_on) || "-"], ["Actual cost", view.actual_cost != null ? inr(view.actual_cost) : "-"],
              ["Repair description", view.repair_description || "-"], ["Parts replaced", view.replaced_parts || "-"]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-slate-100 py-1"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
          <div className="mt-4 flex justify-end"><button autoFocus onClick={() => setView(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Close</button></div>
        </Dialog>
      )}

      {st && (
        <Dialog title={`Update status: ${st.rec.vehicle}`} onClose={() => setSt(null)}>
          <p className="mb-3 text-sm text-slate-600">{st.rec.category}, currently <MChip s={st.rec.status} />. Starting a service puts the vehicle under maintenance, so it cannot be given trips.</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {NEXT[st.rec.status].map((n) => <button key={n} onClick={() => setSt({ ...st, next: n, err: "" })} aria-pressed={st.next === n} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${st.next === n ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-300 hover:bg-slate-50"}`}>{n}</button>)}
          </div>
          {st.next === "Completed" && (
            <div className="space-y-3">
              <label className="block text-sm font-medium">Actual cost (&#8377;)<input type="number" min="0" className={field} value={st.form.actual_cost} onChange={(e) => setSt({ ...st, form: { ...st.form, actual_cost: e.target.value } })} /></label>
              <label className="block text-sm font-medium">Repair description<textarea className={field} rows={2} maxLength={500} value={st.form.repair_description} onChange={(e) => setSt({ ...st, form: { ...st.form, repair_description: e.target.value } })} /></label>
              <label className="block text-sm font-medium">Parts replaced (optional)<input className={field} maxLength={300} value={st.form.replaced_parts} onChange={(e) => setSt({ ...st, form: { ...st.form, replaced_parts: e.target.value } })} /></label>
              <label className="block text-sm font-medium">Completed on<input type="date" className={field} value={st.form.completed_on} onChange={(e) => setSt({ ...st, form: { ...st.form, completed_on: e.target.value } })} /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={st.form.confirm_operational} onChange={(e) => setSt({ ...st, form: { ...st.form, confirm_operational: e.target.checked } })} />The vehicle is checked and operational (return it to service)</label>
            </div>
          )}
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{st.err}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setSt(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Back</button>
            <button disabled={!st.next} onClick={async () => {
              try {
                const body = { status: st.next, ...(st.next === "Completed" ? { ...st.form, actual_cost: Number(st.form.actual_cost) } : {}) };
                const { data } = await api.post(`/maintenance/${st.rec.id}/status`, body);
                setNotice(data.warning ? `Status updated. ${data.warning}` : "Status updated."); setSt(null); load();
              } catch (e) { setSt({ ...st, err: errText(e) }); }
            }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Save</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ScheduleDrawer({ init, vehicles, meta, onClose, onDone }) {
  const [f, setF] = useState(init);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setErr("");
    try { await api.post("/maintenance", { ...f, vehicle_id: Number(f.vehicle_id), estimated_cost: Number(f.estimated_cost) }); onDone(); } catch (e) { setErr(errText(e)); }
  };
  const ok = f.vehicle_id && f.category && f.description.trim().length >= 3 && f.scheduled_date && f.service_centre.trim().length >= 2 && f.estimated_cost !== "";
  return (
    <Drawer title="Schedule maintenance" onClose={onClose}>
      <div className="space-y-4">
        <label className="block text-sm font-medium">Vehicle <span className="text-red-600">*</span>
          <select className={field} value={f.vehicle_id} onChange={set("vehicle_id")}><option value="">Select vehicle</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number} ({v.vehicle_type})</option>)}</select>
        </label>
        <label className="block text-sm font-medium">Maintenance category <span className="text-red-600">*</span>
          <select className={field} value={f.category} onChange={set("category")}><option value="">Select category</option>{meta.categories.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="block text-sm font-medium">Maintenance description <span className="text-red-600">*</span>
          <textarea className={field} rows={3} maxLength={500} placeholder="Enter maintenance details..." value={f.description} onChange={set("description")} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Scheduled date <span className="text-red-600">*</span><input type="date" className={field} value={f.scheduled_date} onChange={set("scheduled_date")} /></label>
          <label className="block text-sm font-medium">Service centre <span className="text-red-600">*</span>
            <input className={field} list="centres" placeholder="Select or type" value={f.service_centre} onChange={set("service_centre")} />
            <datalist id="centres">{meta.centres.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
        </div>
        <label className="block text-sm font-medium">Estimated cost (&#8377;) <span className="text-red-600">*</span><input type="number" min="0" className={field} placeholder="Enter estimated cost" value={f.estimated_cost} onChange={set("estimated_cost")} /></label>
        <p role="alert" className="min-h-5 text-sm text-red-600">{err}</p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button onClick={save} disabled={!ok} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Schedule</button>
        </div>
      </div>
    </Drawer>
  );
}

export default function Maintenance() {
  return <AppShell active="maintenance" title="Maintenance management" subtitle="Schedule, track and manage vehicle maintenance.">{() => <Content />}</AppShell>;
}
