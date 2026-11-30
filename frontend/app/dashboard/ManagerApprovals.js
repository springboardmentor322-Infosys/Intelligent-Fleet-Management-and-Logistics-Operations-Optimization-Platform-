"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import { Card, Dialog, errText, field } from "./ui";

const TABS = [["all", "All requests"], ["pending", "Pending requests"], ["approved", "Approved managers"], ["rejected", "Rejected requests"]];
const CHIP = { pending: "border-amber-500 bg-amber-100 text-amber-800", approved: "border-green-600 text-green-700", rejected: "border-red-500 text-red-600" };
const LABEL = { pending: "Pending", approved: "Approved", rejected: "Rejected" };
const fmt = (s) => (s ? new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "-");

export default function ManagerApprovals({ onCounts }) {
  const [tab, setTab] = useState("pending");
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, approved: 0, rejected: 0 });
  const [dlg, setDlg] = useState(null); // { type: "view" | "approve" | "reject", row }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/admin/managers", { params: { status: tab === "all" ? undefined : tab } });
      setRows(data.items); setCounts(data.counts); onCounts?.(data.counts);
    } catch (e) { setError(errText(e)); }
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const open = (type, row) => { setError(""); setReason(""); setDlg({ type, row }); };
  const close = () => { setDlg(null); setError(""); };

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const body = dlg.type === "reject" ? { reason: reason.trim() || null } : undefined;
      await api.post(`/admin/managers/${dlg.row.id}/${dlg.type}`, body);
      setNotice(`${dlg.row.full_name} was ${dlg.type === "approve" ? "approved" : "rejected"}.`);
      setDlg(null); await load();
    } catch (e) { setError(errText(e)); if (e?.response?.status === 409) load(); }
    setBusy(false);
  };

  const btn = "rounded border px-2 py-1 text-sm";
  return (
    <Card title="Manager approvals" id="approvals">
      {notice && <p role="status" className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {!dlg && error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => { setTab(k); setNotice(""); }} aria-pressed={tab === k}
            className={`rounded-full border px-3 py-1 text-sm ${tab === k ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 hover:bg-slate-50"}`}>
            {label} <span className={k === "pending" && counts.pending > 0 && tab !== k ? "font-bold text-amber-600" : "opacity-70"}>({counts[k]})</span>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-slate-500"><tr>{["Manager name", "Email", "Phone", "Registered", "Status", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.approval_status === "pending" ? "border-t border-amber-200 bg-amber-50" : "border-t border-slate-100"}>
                <td className="px-3 py-2 font-medium">{r.full_name}</td>
                <td className="px-3 py-2">{r.email}</td>
                <td className="px-3 py-2">{r.phone || <span className="text-slate-400">Not provided</span>}</td>
                <td className="px-3 py-2">{fmt(r.created_at)}</td>
                <td className="px-3 py-2"><span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${CHIP[r.approval_status]}`}>{LABEL[r.approval_status]}</span></td>
                <td className="space-x-2 px-3 py-2">
                  <button onClick={() => open("view", r)} className={`${btn} border-slate-300 hover:bg-slate-50`}>View</button>
                  {r.approval_status === "pending" && (
                    <>
                      <button onClick={() => open("approve", r)} className={`${btn} border-green-600 text-green-700 hover:bg-green-50`}>Approve</button>
                      <button onClick={() => open("reject", r)} className={`${btn} border-red-300 text-red-600 hover:bg-red-50`}>Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-8 text-center text-slate-500">No manager requests in this view.</p>}
      </div>

      {dlg?.type === "view" && (
        <Dialog title="Manager request" onClose={close}>
          <dl className="space-y-2 text-sm">
            {[["Name", dlg.row.full_name], ["Email", dlg.row.email], ["Phone", dlg.row.phone || "Not provided"], ["Registered", fmt(dlg.row.created_at)],
              ["Status", LABEL[dlg.row.approval_status]], ["Reviewed by", dlg.row.reviewed_by || "-"], ["Reviewed on", fmt(dlg.row.reviewed_at)],
              ["Rejection reason", dlg.row.rejection_reason || "-"]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-slate-100 pb-1"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
          <div className="mt-5 flex justify-end"><button autoFocus onClick={close} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Close</button></div>
        </Dialog>
      )}

      {(dlg?.type === "approve" || dlg?.type === "reject") && (
        <Dialog title={dlg.type === "approve" ? "Approve this manager?" : "Reject this request?"} onClose={close}>
          <p className="text-sm text-slate-600">
            {dlg.type === "approve"
              ? `${dlg.row.full_name} (${dlg.row.email}) will be able to sign in and use manager features.`
              : `${dlg.row.full_name} (${dlg.row.email}) will not be able to sign in. The record is kept for your review.`}
          </p>
          {dlg.type === "reject" && (
            <label className="mt-3 block text-sm font-medium">Reason (optional)
              <textarea className={field} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{error}</p>
          <div className="mt-3 flex justify-end gap-2">
            <button onClick={close} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
            <button autoFocus onClick={submit} disabled={busy}
              className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${dlg.type === "approve" ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}`}>
              {busy ? "Please wait..." : dlg.type === "approve" ? "Approve" : "Reject"}
            </button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}
