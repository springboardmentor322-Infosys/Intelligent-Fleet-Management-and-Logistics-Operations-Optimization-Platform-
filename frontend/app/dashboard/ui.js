export const errText = (e) => {
  const d = e?.response?.data?.detail;
  return Array.isArray(d) ? d.map((x) => x.msg).join(", ") : d || "Something went wrong.";
};

export const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200";

export function Card({ title, id, children, className = "" }) {
  return (
    <section id={id} className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      <h2 className="mb-4 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Dialog({ title, onClose, wide, children }) {
  return (
    <div className="fixed inset-0 z-20 grid place-items-center overflow-auto bg-black/50 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-xl bg-white p-6 shadow-xl`}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg px-2 text-2xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700">&times;</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const STATUS_CHIP = {
  Created: "border-slate-400 text-slate-600", Assigned: "border-purple-500 text-purple-700", "In Transit": "border-blue-500 text-blue-700",
  Delayed: "border-red-500 bg-red-50 text-red-700", Delivered: "border-green-600 text-green-700", Cancelled: "border-slate-300 text-slate-400",
  Scheduled: "border-purple-500 text-purple-700", "In Progress": "border-blue-500 text-blue-700", Completed: "border-green-600 text-green-700",
};
export const STATUS_COLOR = { Assigned: "#7c3aed", "In Transit": "#2563eb", Delayed: "#dc2626", Delivered: "#16a34a" };

export function Chip({ s }) {
  return <span className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_CHIP[s] || ""}`}>{s}</span>;
}

export const fmtDT = (s) => (s ? new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-");
export const hm = (min) => `${Math.floor(min / 60)}h ${Math.round(min % 60)}m`;

export const MODE_LABEL = { shortest: "Shortest", fastest: "Fastest", traffic_avoidance: "Traffic avoidance", fuel_efficient: "Fuel efficient" };
export const MODE_COLOR = { shortest: "#0ea5e9", fastest: "#2563eb", traffic_avoidance: "#16a34a", fuel_efficient: "#d97706" };

export const tripCode = (id) => `TRP-${String(id).padStart(3, "0")}`;

const STEPS = ["Created", "Assigned", "In Transit", "Delivered", "Cancelled"];

// Shipment progress: Created > Assigned > In Transit > Delivered, with Cancelled at the end.
export function Stepper({ events = [], status }) {
  const at = {};
  events.forEach((e) => { if (!at[e.status] && e.status !== "Delayed") at[e.status] = e.created_at; });
  const cur = status === "Delayed" ? "In Transit" : status;
  return (
    <ol className="relative flex items-start justify-between gap-2">
      <div className="absolute left-[10%] right-[10%] top-[18px] h-0.5 bg-slate-200" aria-hidden="true" />
      {STEPS.map((s) => {
        const isCur = s === cur;
        const done = Boolean(at[s]) && (!isCur || s === "Delivered");
        const bad = (s === "Cancelled" && isCur) || (s === "In Transit" && status === "Delayed");
        const ring = bad ? "border-red-500 bg-red-50 text-red-600" : done ? "border-green-600 bg-green-600 text-white"
          : isCur ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-400";
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center text-center text-xs">
            <span className={`grid h-9 w-9 place-items-center rounded-full border-2 text-sm font-bold ${ring}`}>{done ? "✓" : s === "Cancelled" && isCur ? "×" : isCur ? "●" : ""}</span>
            <b className="mt-1">{s}</b>
            <span className="text-slate-500">{at[s] ? fmtDT(at[s]) : "-"}</span>
          </li>
        );
      })}
    </ol>
  );
}

export const SOURCE_LABEL = { simulated: "Simulated test data", gps: "Phone GPS", device: "GPS tracker", devtest: "Test tracker (simulated device)" };

// Compass bearing in degrees (0 = north) from one point to another; used to turn the vehicle icon in its direction of travel.
export const bearing = (la1, lo1, la2, lo2) => {
  const r = Math.PI / 180;
  const y = Math.sin((lo2 - lo1) * r) * Math.cos(la2 * r);
  const x = Math.cos(la1 * r) * Math.sin(la2 * r) - Math.sin(la1 * r) * Math.cos(la2 * r) * Math.cos((lo2 - lo1) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
};
export const routeHeading = (points, lat, lng) => {
  if (!points || points.length < 2) return 0;
  let best = 0, bd = Infinity;
  points.forEach((p, i) => { const d = (p[0] - lat) ** 2 + (p[1] - lng) ** 2; if (d < bd) { bd = d; best = i; } });
  const i = Math.min(best, points.length - 2);
  return bearing(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
};

export const DRIVER_STATUS_CHIP = { "On Route": "bg-green-100 text-green-700", "At Stop": "bg-blue-100 text-blue-700", Delayed: "bg-red-100 text-red-700", Available: "bg-teal-100 text-teal-700", "Off Duty": "bg-slate-200 text-slate-600", Deactivated: "bg-slate-800 text-white" };
export const DRIVER_STATUS_COLOR = { "On Route": "#16a34a", "At Stop": "#2563eb", Delayed: "#dc2626", Available: "#0d9488", "Off Duty": "#6b7280", Deactivated: "#111827" };
export function DriverChip({ s }) {
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${DRIVER_STATUS_CHIP[s] || ""}`}>{s}</span>;
}
export const initials = (name) => String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
export const fmtDate = (s) => (s ? new Date(`${String(s).slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : null);

export const inr = (n) => `\u20B9${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

// A panel that slides in from the right (used for forms such as Schedule Maintenance).
export function Drawer({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-black/40" onKeyDown={(e) => e.key === "Escape" && onClose()} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={title} className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg px-2 text-2xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700">&times;</button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <span>Showing {from} - {Math.min(page * pageSize, total)} of {total} records</span>
      <span className="flex items-center gap-1">
        <button onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page" className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-40">&lsaquo;</button>
        <span className="px-2">Page {page} of {pages}</span>
        <button onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page" className="rounded border border-slate-300 px-2.5 py-1 disabled:opacity-40">&rsaquo;</button>
      </span>
    </div>
  );
}

export const MAINT_CHIP = { Scheduled: "bg-blue-100 text-blue-700", "In Progress": "bg-amber-100 text-amber-800", Completed: "bg-green-100 text-green-700", Cancelled: "bg-slate-200 text-slate-600", Overdue: "bg-red-100 text-red-700", Upcoming: "bg-amber-100 text-amber-800", Resolved: "bg-green-100 text-green-700", Open: "bg-blue-100 text-blue-700" };
export function MChip({ s }) { return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${MAINT_CHIP[s] || "bg-slate-100 text-slate-600"}`}>{s}</span>; }
