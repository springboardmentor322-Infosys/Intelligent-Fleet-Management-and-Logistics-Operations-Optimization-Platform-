"use client";
import { useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import { Card } from "./ui";

// A number that counts up (or down) to its new value, so changes are easy to notice.
export function CountUp({ value, suffix = "" }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const to = Number(value) || 0;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setShown(to); from.current = to; return undefined; }
    const began = performance.now(), a = from.current;
    let raf;
    const step = (t) => {
      const p = Math.min(1, (t - began) / 700);
      setShown(a + (to - a) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step); else from.current = to;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{Math.round(shown).toLocaleString()}{suffix}</>;
}

const SHIP_COLOR = { Created: "#94a3b8", Assigned: "#7c3aed", "In Transit": "#2563eb", Delayed: "#dc2626", Delivered: "#16a34a", Cancelled: "#cbd5e1" };

function Ring({ parts, total, center, sub, size = 128 }) {
  const r = 42, C = 2 * Math.PI * r;
  let used = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="11" />
        {parts.map((p) => {
          const len = total ? (p.value / total) * C : 0;
          const el = <circle key={p.label} cx="50" cy="50" r={r} fill="none" stroke={p.color} strokeWidth="11" strokeLinecap="butt" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-used} style={{ transition: "stroke-dasharray 0.9s ease" }} />;
          used += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><p className="text-2xl font-extrabold">{center}</p><p className="text-xs text-slate-500">{sub}</p></div></div>
    </div>
  );
}

function Bars({ data }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex h-48 items-end gap-3" role="img" aria-label="Deliveries per day over the last 7 days">
      {data.map((d, i) => (
        <div key={d.date} className="flex flex-1 flex-col items-center justify-end gap-1">
          <b className="text-xs">{d.count}</b>
          <div className={`w-full rounded-t-md transition-all duration-700 ${i === data.length - 1 ? "bg-gradient-to-t from-blue-700 to-sky-400" : "bg-blue-200"}`} style={{ height: `${(d.count / max) * 128}px`, minHeight: d.count ? 6 : 2 }} />
          <span className="text-xs text-slate-500">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

function List({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="space-y-3 text-sm">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between"><span className="truncate pr-3">{r.label}</span><b>{r.value}</b></div>
          <div className="mt-1 h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-blue-500 transition-all duration-700" style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

// Charts for staff. Refreshes every 10 seconds; built with plain SVG and CSS, no chart library.
export default function Analytics() {
  const [a, setA] = useState(null);
  useEffect(() => {
    const load = () => api.get("/dashboard/analytics").then((r) => setA(r.data)).catch(() => {});
    load();
    const i = setInterval(() => { if (!document.hidden) load(); }, 10000);
    return () => clearInterval(i);
  }, []);
  if (!a) return <div className="h-56 animate-pulse rounded-2xl bg-slate-200" aria-busy="true" aria-label="Loading analytics" />;

  const statusParts = Object.keys(SHIP_COLOR).map((k) => ({ label: k, value: a.shipments_by_status[k] || 0, color: SHIP_COLOR[k] }));
  const shipTotal = statusParts.reduce((s, p) => s + p.value, 0);
  const vs = a.vehicles_by_status;
  const usable = (vs.Active || 0) + (vs.Idle || 0);
  const util = usable ? Math.round((100 * (vs.Active || 0)) / usable) : 0;
  const rate = a.on_time.rate;
  const trend = a.trend_pct;
  return (
    <section aria-label="Analytics" className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Deliveries, last 7 days" className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-baseline gap-3">
            <p className="text-4xl font-extrabold"><CountUp value={a.deliveries_total_7d} /></p>
            <span className="text-sm text-slate-500">delivered this week</span>
            {trend != null && <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${trend >= 0 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{trend >= 0 ? "▲" : "▼"} {Math.abs(trend)}% vs last week</span>}
          </div>
          <Bars data={a.deliveries_7d} />
        </Card>
        <Card title="Shipments by status">
          <div className="flex items-center gap-4">
            <Ring parts={statusParts} total={shipTotal} center={<CountUp value={shipTotal} />} sub="shipments" />
            <ul className="space-y-1.5 text-sm">{statusParts.map((p) => <li key={p.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />{p.label}<b className="ml-auto pl-3">{p.value}</b></li>)}</ul>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Fleet utilization">
          <div className="flex items-center gap-4">
            <Ring parts={[{ label: "Active", value: util, color: "#16a34a" }]} total={100} center={<><CountUp value={util} />%</>} sub="on the road" size={112} />
            <ul className="space-y-1 text-sm"><li>Active <b>{vs.Active || 0}</b></li><li>Idle <b>{vs.Idle || 0}</b></li><li>Maintenance <b>{vs.Maintenance || 0}</b></li></ul>
          </div>
        </Card>
        <Card title="On-time deliveries, 30 days">
          <div className="flex items-center gap-4">
            <Ring parts={[{ label: "On time", value: rate ?? 0, color: rate == null ? "#e2e8f0" : rate >= 80 ? "#16a34a" : rate >= 50 ? "#f59e0b" : "#dc2626" }]} total={100}
              center={rate == null ? "-" : <><CountUp value={rate} />%</>} sub={rate == null ? "no trips yet" : "on time"} size={112} />
            <p className="text-sm text-slate-600">{a.on_time.on_time} of {a.on_time.completed} completed trips arrived within 10 minutes of the original ETA.</p>
          </div>
        </Card>
        <Card title="Distance covered, 30 days">
          <p className="text-4xl font-extrabold"><CountUp value={a.distance_30d} /> <span className="text-lg font-semibold text-slate-500">km</span></p>
          <p className="mt-1 text-sm text-slate-500">on completed trips</p>
        </Card>
        <Card title="Top drivers (completed trips)"><List rows={a.top_drivers.map((d) => ({ label: d.name, value: d.trips }))} empty="No completed trips yet." /></Card>
      </div>

      <Card title="Busiest routes"><List rows={a.top_routes.map((r) => ({ label: `${r.origin} to ${r.destination}`, value: r.count }))} empty="Routes appear once shipments are created." /></Card>
    </section>
  );
}
