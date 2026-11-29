"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import { errText, fmtDate, fmtDT, MChip } from "../dashboard/ui";

const TABS = [["Upcoming", { status: "Open", kind: "Upcoming" }], ["Overdue", { status: "Open", kind: "Overdue" }], ["Resolved", { status: "Resolved" }], ["All", { status: "All" }]];

// Upcoming, overdue and resolved maintenance alerts. Shown as a tab of the Maintenance page.
export default function MaintenanceAlerts({ initial = "Overdue", onChange, onOpenRecords }) {
  const [tab, setTab] = useState(initial);
  const [data, setData] = useState({ counts: { upcoming: 0, overdue: 0, resolved: 0 }, items: [] });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const params = TABS.find(([k]) => k === tab)[1];
  const load = useCallback(() => api.get("/maintenance/alerts", { params }).then((r) => setData(r.data)).catch((e) => setError(errText(e))), [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 15000); return () => clearInterval(i); }, [load]);

  const check = async () => {
    setError("");
    try { const { data: r } = await api.post("/maintenance/alerts/refresh"); setNotice(`Checked: ${r.created} new, ${r.updated} changed, ${r.removed} removed.`); load(); onChange?.(); } catch (e) { setError(errText(e)); }
  };
  const resolve = async (a) => {
    setError("");
    try { await api.post(`/maintenance/alerts/${a.id}/resolve`); setNotice(`Alert for ${a.vehicle} resolved.`); load(); onChange?.(); } catch (e) { setError(errText(e)); }
  };

  return (
    <div>
      {notice && <p role="status" className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map(([k]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`rounded-full border px-3 py-1 text-sm ${tab === k ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 hover:bg-slate-50"}`}>
            {k}{k !== "All" && <span className="ml-1 opacity-80">({data.counts[k.toLowerCase()]})</span>}
          </button>
        ))}
        <button onClick={check} className="ml-auto rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Check now</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-slate-500"><tr>{["Vehicle no.", "Maintenance category", "Due date", "Alert", "Timing", "Service", "Action"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {data.items.map((a) => (
              <tr key={a.id} className={`border-t border-slate-100 ${a.status === "Open" && a.kind === "Overdue" ? "bg-red-50" : ""}`}>
                <td className="px-3 py-2 font-medium">{a.vehicle}</td><td className="px-3 py-2">{a.category}</td><td className="px-3 py-2">{fmtDate(a.due_date)}</td>
                <td className="px-3 py-2"><MChip s={a.status === "Resolved" ? "Resolved" : a.kind} /></td>
                <td className="px-3 py-2">{a.status === "Resolved" ? `Resolved ${fmtDT(a.resolved_at)}` : a.days < 0 ? `${-a.days} day(s) overdue` : a.days === 0 ? "Due today" : `In ${a.days} day(s)`}</td>
                <td className="px-3 py-2"><MChip s={a.record_status} /></td>
                <td className="px-3 py-2">
                  {a.resolvable ? <button onClick={() => resolve(a)} className="rounded border border-green-600 px-2 py-1 text-green-700 hover:bg-green-50">Mark resolved</button>
                    : a.status === "Open" ? <button onClick={onOpenRecords} className="text-blue-700 hover:underline">Open records</button> : "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.items.length === 0 && <p className="py-8 text-center text-slate-500">No alerts here. Alerts appear when a service is due within 7 days or has passed its date.</p>}
      </div>
      <p className="mt-3 text-xs text-slate-500">An alert can be resolved once its maintenance is completed (or cancelled). Alerts are also checked automatically every day by the background job.</p>
    </div>
  );
}
