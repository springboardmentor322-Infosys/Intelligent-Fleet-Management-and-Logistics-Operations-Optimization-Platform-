"use client";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, fmtDT } from "../dashboard/ui";

function Content() {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [only, setOnly] = useState(false);
  const load = useCallback(() => api.get("/notifications", { params: { limit: 100 } }).then((r) => setData(r.data)).catch(() => {}), []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 8000); return () => clearInterval(i); }, [load]);
  const open = async (n) => { await api.post(`/notifications/${n.id}/read`).catch(() => {}); if (n.link) window.location.href = n.link; else load(); };
  const readAll = async () => { await api.post("/notifications/read").catch(() => {}); load(); };
  const items = data.items.filter((n) => !only || !n.read);
  return (
    <Card title={`Notifications (${data.unread} unread)`}>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        {[["All", false], ["Unread only", true]].map(([label, v]) => (
          <button key={label} onClick={() => setOnly(v)} aria-pressed={only === v} className={`rounded-full border px-3 py-1 ${only === v ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 hover:bg-slate-50"}`}>{label}</button>
        ))}
        {data.unread > 0 && <button onClick={readAll} className="ml-auto text-blue-700 hover:underline">Mark all read</button>}
      </div>
      {items.length === 0 && <p className="py-8 text-center text-slate-500">{only ? "No unread notifications." : "Nothing here yet. Trip assignments, delays, maintenance alerts and messages appear here."}</p>}
      <ul className="divide-y divide-slate-100">
        {items.map((n) => (
          <li key={n.id}>
            <button onClick={() => open(n)} className={`flex w-full gap-3 px-2 py-3 text-left hover:bg-slate-50 ${n.read ? "text-slate-500" : ""}`}>
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-blue-600"}`} />
              <span><b className="block text-sm">{n.title}</b><span className="block text-sm">{n.body}</span><span className="block text-xs text-slate-400">{fmtDT(n.created_at)}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Notifications() {
  return <AppShell active="notifications" title="Notifications" subtitle="Everything FleetFlow has told you.">{() => <Content />}</AppShell>;
}
