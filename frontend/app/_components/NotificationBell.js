"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import { fmtDT } from "../dashboard/ui";

// In-app notifications: checked every few seconds; a pop-up appears when a new one arrives.
export default function NotificationBell() {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const seen = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data: d } = await api.get("/notifications");
      const newest = d.items[0]?.id ?? 0;
      if (seen.current !== null && newest > seen.current) { setToast(d.items[0]); setTimeout(() => setToast(null), 8000); }
      seen.current = newest;
      setData(d);
    } catch {}
  }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 5000); return () => clearInterval(i); }, [load]);

  const go = async (n) => { await api.post(`/notifications/${n.id}/read`).catch(() => {}); if (n.link) window.location.href = n.link; else load(); };
  const readAll = async () => { await api.post("/notifications/read").catch(() => {}); load(); };

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50">
        Notifications{data.unread > 0 && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl">
          <div className="flex items-center justify-between px-2 py-1 text-sm"><b>Notifications</b>{data.unread > 0 && <button onClick={readAll} className="text-blue-700 hover:underline">Mark all read</button>}</div>
          {data.items.length === 0 && <p className="p-3 text-sm text-slate-500">Nothing yet. Trip assignments and shipment alerts appear here.</p>}
          <ul className="max-h-96 overflow-y-auto">
            {data.items.map((n) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={`block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50 ${n.read ? "text-slate-500" : ""}`}>
                  <span className="flex items-center gap-2 font-semibold">{!n.read && <span className="h-2 w-2 rounded-full bg-blue-600" />}{n.title}</span>
                  <span className="block">{n.body}</span><span className="block text-xs text-slate-400">{fmtDT(n.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
          <a href="/notifications" className="mt-1 block border-t border-slate-100 px-2 pt-2 text-center text-sm text-blue-700 hover:underline">View all notifications</a>
        </div>
      )}
      {toast && (
        <button onClick={() => go(toast)} role="status" className="fixed right-4 top-4 z-40 w-80 rounded-xl border-l-4 border-blue-600 bg-white p-4 text-left text-sm shadow-xl">
          <b className="block">{toast.title}</b>{toast.body}
        </button>
      )}
    </div>
  );
}
