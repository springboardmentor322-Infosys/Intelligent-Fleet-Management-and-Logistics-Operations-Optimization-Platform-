"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import { blobError, downloadFile } from "../../lib/download";
import AppShell from "../_components/AppShell";
import { Card, errText, field, fmtDate, fmtDT, inr, MChip } from "../dashboard/ui";

function Content() {
  const [tab, setTab] = useState("maintenance");
  const [vehicles, setVehicles] = useState([]);
  const [meta, setMeta] = useState({ categories: [] });
  const [f, setF] = useState({ vehicle_id: "", category: "", status: "", from: "", to: "" });
  const [rep, setRep] = useState(null);
  const [files, setFiles] = useState([]);
  const [snap, setSnap] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const params = { vehicle_id: f.vehicle_id || undefined, category: f.category || undefined, status: f.status || undefined, from: f.from || undefined, to: f.to || undefined };
  const loadReport = useCallback(() => api.get("/maintenance/report", { params }).then((r) => setRep(r.data)).catch((e) => setError(errText(e))), [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadFiles = useCallback(() => Promise.all([api.get("/reports/files"), api.get("/analytics/snapshots/latest")]).then(([a, b]) => { setFiles(a.data); setSnap(b.data); }).catch(() => {}), []);
  useEffect(() => { Promise.all([api.get("/vehicles"), api.get("/maintenance/meta")]).then(([v, m]) => { setVehicles(v.data); setMeta(m.data); }).catch(() => {}); }, []);
  useEffect(() => { loadReport(); }, [loadReport]);
  useEffect(() => { loadFiles(); const i = setInterval(() => { if (!document.hidden) loadFiles(); }, 15000); return () => clearInterval(i); }, [loadFiles]);

  const exportAs = async (fmt) => { setError(""); setBusy(fmt); try { await downloadFile("/maintenance/report/export", { ...params, format: fmt }, `maintenance-report.${fmt}`); } catch (e) { setError(await blobError(e)); } setBusy(""); };
  const generate = async (kind) => { setError(""); setBusy(kind); try { const { data } = await api.post(`/reports/generate/${kind}`); setNotice(`Report created: ${data.filename}`); loadFiles(); } catch (e) { setError(errText(e)); } setBusy(""); };
  const download = async (r) => { setError(""); try { await downloadFile(`/reports/files/${r.id}/download`, undefined, r.filename); } catch (e) { setError(await blobError(e)); } };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const c = rep?.counts, tot = rep?.totals;

  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-2 border-b border-slate-200">
        {[["maintenance", "Maintenance report"], ["files", "Generated reports"]].map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{label}</button>
        ))}
      </div>

      {tab === "maintenance" && (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <label className="text-sm font-medium">Vehicle<select className={field} value={f.vehicle_id} onChange={set("vehicle_id")}><option value="">All vehicles</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}</select></label>
            <label className="text-sm font-medium">Category<select className={field} value={f.category} onChange={set("category")}><option value="">All categories</option>{meta.categories.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="text-sm font-medium">Status<select className={field} value={f.status} onChange={set("status")}><option value="">All status</option>{["Scheduled", "In Progress", "Completed", "Cancelled", "Overdue"].map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="text-sm font-medium">From<input type="date" className={field} value={f.from} onChange={set("from")} /></label>
            <label className="text-sm font-medium">To<input type="date" className={field} value={f.to} onChange={set("to")} /></label>
            <div className="ml-auto flex gap-2">
              <button onClick={() => exportAs("xlsx")} disabled={busy === "xlsx"} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">{busy === "xlsx" ? "Preparing..." : "Export Excel"}</button>
              <button onClick={() => exportAs("pdf")} disabled={busy === "pdf"} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">{busy === "pdf" ? "Preparing..." : "Export PDF"}</button>
            </div>
          </div>

          {rep && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[["Scheduled", c.scheduled, "border-blue-200 bg-blue-50"], ["Completed", c.completed, "border-green-200 bg-green-50"], ["Pending", c.pending, "border-amber-200 bg-amber-50"], ["Overdue", c.overdue, "border-red-200 bg-red-50"]].map(([k, v, tone]) => (
                  <div key={k} className={`rounded-2xl border p-4 shadow-sm ${tone}`}><p className="text-sm text-slate-600">{k} maintenance</p><p className="text-4xl font-extrabold">{v}</p></div>
                ))}
              </div>
              <div className="grid gap-5 lg:grid-cols-3">
                <Card title="Maintenance expenses" className="lg:col-span-1">
                  <p className="text-sm text-slate-500">Fleet total (completed)</p><p className="text-3xl font-extrabold">{inr(tot.fleet_actual)}</p>
                  <p className="mt-2 text-sm text-slate-500">Estimated cost of pending work</p><p className="text-xl font-bold">{inr(tot.fleet_pending_estimate)}</p>
                </Card>
                <Card title="Expense by vehicle" className="lg:col-span-2">
                  <div className="max-h-48 overflow-y-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr>{["Vehicle", "Records", "Spent (completed)", "Pending estimate"].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
                    <tbody>{tot.by_vehicle.map((v) => <tr key={v.vehicle} className="border-t border-slate-100"><td className="px-2 py-1.5 font-medium">{v.vehicle}</td><td className="px-2 py-1.5">{v.records}</td><td className="px-2 py-1.5">{inr(v.actual)}</td><td className="px-2 py-1.5">{inr(v.pending_estimate)}</td></tr>)}</tbody></table>
                    {tot.by_vehicle.length === 0 && <p className="py-4 text-center text-slate-500">No records for these filters.</p>}</div>
                </Card>
              </div>
              <Card title={`Records (${rep.rows.length})`}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="text-slate-500"><tr>{["Vehicle", "Category", "Scheduled", "Service centre", "Status", "Estimated", "Completed", "Actual cost", "Parts"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                    <tbody>
                      {rep.rows.map((r) => (
                        <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-2 font-medium">{r.vehicle}</td><td className="px-3 py-2">{r.category}</td><td className="px-3 py-2">{fmtDate(r.scheduled_date)}</td><td className="px-3 py-2">{r.service_centre}</td>
                          <td className="px-3 py-2"><MChip s={r.overdue ? "Overdue" : r.status} /></td><td className="px-3 py-2">{inr(r.estimated_cost)}</td><td className="px-3 py-2">{fmtDate(r.completed_on) || "-"}</td>
                          <td className="px-3 py-2">{r.actual_cost != null ? inr(r.actual_cost) : "-"}</td><td className="px-3 py-2">{r.replaced_parts || "-"}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  {rep.rows.length === 0 && <p className="py-6 text-center text-slate-500">No maintenance records match these filters.</p>}
                </div>
              </Card>
            </>
          )}
        </>
      )}

      {tab === "files" && (
        <Card title="Generated reports">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button onClick={() => generate("maintenance")} disabled={!!busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{busy === "maintenance" ? "Generating..." : "Generate maintenance report now"}</button>
            <button onClick={() => generate("fuel")} disabled={!!busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-60">{busy === "fuel" ? "Generating..." : "Generate fuel report now"}</button>
          </div>
          <p className="mb-3 text-sm text-slate-600">The background jobs also create these files by themselves: a maintenance report every day and a fuel report every Monday.
            {snap?.created_at ? ` Analytics were last updated by the background job on ${fmtDT(snap.created_at)}.` : " The analytics background job has not run yet."}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-slate-500"><tr>{["Report", "File", "Created", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{files.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-2 capitalize">{r.kind}</td><td className="px-3 py-2">{r.filename}</td><td className="px-3 py-2">{fmtDT(r.created_at)}</td>
                <td className="px-3 py-2"><button onClick={() => download(r)} className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50">Download</button></td></tr>)}</tbody>
            </table>
            {files.length === 0 && <p className="py-6 text-center text-slate-500">No reports yet. Generate one now, or start the background jobs.</p>}
          </div>
        </Card>
      )}
    </div>
  );
}

export default function Reports() {
  return <AppShell active="reports" title="Reports" subtitle="Maintenance expenses and records, with PDF and Excel export.">{() => <Content />}</AppShell>;
}
