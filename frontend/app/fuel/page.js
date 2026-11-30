"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import { blobError, downloadFile } from "../../lib/download";
import AppShell from "../_components/AppShell";
import { Card, Drawer, errText, field, fmtDate, inr, Pager } from "../dashboard/ui";

const FuelCharts = dynamic(() => import("../_components/FuelCharts"), { ssr: false, loading: () => <p className="p-6 text-slate-500">Loading charts...</p> });
const todayIso = () => new Date().toISOString().slice(0, 10);
const EMPTY = { vehicle_id: "", fuel_type: "Diesel", quantity: "", price_per_unit: "", filled_on: todayIso() };

function Content() {
  const [meta, setMeta] = useState({ fuel_types: [], units: {} });
  const [vehicles, setVehicles] = useState([]);
  const [recs, setRecs] = useState({ items: [], total: 0 });
  const [sum, setSum] = useState(null);
  const [f, setF] = useState({ vehicle_id: "", fuel_type: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(null);
  const [del, setDel] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const params = { vehicle_id: f.vehicle_id || undefined, fuel_type: f.fuel_type || undefined, from: f.from || undefined, to: f.to || undefined };
  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([api.get("/fuel/records", { params: { ...params, page, page_size: 10 } }), api.get("/fuel/summary", { params })]);
      setRecs(r.data); setSum(s.data);
    } catch (e) { setError(errText(e)); }
  }, [f, page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { Promise.all([api.get("/fuel/meta"), api.get("/vehicles")]).then(([m, v]) => { setMeta(m.data); setVehicles(v.data); }).catch(() => {}); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden && !drawer) load(); }, 15000); return () => clearInterval(i); }, [load, drawer]);

  const exportAs = async (fmt) => { setError(""); try { await downloadFile("/fuel/report/export", { ...params, format: fmt }, `fuel-report.${fmt}`); } catch (e) { setError(await blobError(e)); } };
  const remove = async (r) => {
    if (del !== r.id) { setDel(r.id); return; }
    setDel(null);
    try { await api.delete(`/fuel/records/${r.id}`); setNotice("Fuel record deleted."); load(); } catch (e) { setError(errText(e)); }
  };
  const t = sum?.totals;
  const unit = f.fuel_type ? meta.units[f.fuel_type] : null;
  const setFilter = (k) => (e) => { setPage(1); setF({ ...f, [k]: e.target.value }); };

  return (
    <div className="space-y-5">
      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-700">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="text-sm font-medium">Vehicle<select className={field} value={f.vehicle_id} onChange={setFilter("vehicle_id")}><option value="">All vehicles</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}</select></label>
        <label className="text-sm font-medium">Fuel type<select className={field} value={f.fuel_type} onChange={setFilter("fuel_type")}><option value="">All</option>{meta.fuel_types.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="text-sm font-medium">From<input type="date" className={field} value={f.from} onChange={setFilter("from")} /></label>
        <label className="text-sm font-medium">To<input type="date" className={field} value={f.to} onChange={setFilter("to")} /></label>
        {(f.vehicle_id || f.fuel_type || f.from || f.to) && <button onClick={() => { setPage(1); setF({ vehicle_id: "", fuel_type: "", from: "", to: "" }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Clear</button>}
        <div className="ml-auto flex gap-2">
          <button onClick={() => exportAs("xlsx")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">Export Excel</button>
          <button onClick={() => exportAs("pdf")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">Export PDF</button>
          <button onClick={() => setDrawer({ ...EMPTY })} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Add fuel record</button>
        </div>
      </div>

      {t && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[["Total fuel expense", inr(t.cost), "border-amber-200 bg-amber-50"], [`Total quantity${unit ? ` (${unit})` : ""}`, `${t.quantity.toLocaleString()}${unit ? "" : " (mixed units)"}`, "border-blue-200 bg-blue-50"],
            ["Average efficiency", t.avg_efficiency != null ? `${t.avg_efficiency} km/unit` : "n/a", "border-purple-200 bg-purple-50"], ["Fuel records", t.records, "border-green-200 bg-green-50"]].map(([k, v, tone]) => (
            <div key={k} className={`rounded-2xl border p-4 shadow-sm ${tone}`}><p className="text-sm text-slate-600">{k}</p><p className="text-3xl font-extrabold">{v}</p></div>
          ))}
        </div>
      )}

      {sum && <FuelCharts s={sum} />}

      {sum && (
        <Card title="Vehicle-wise fuel analysis">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-slate-500"><tr>{["Vehicle", "Fuel", "Quantity", "Expense", "Distance", "Efficiency", "Cost per km", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {sum.vehicles.map((v) => (
                  <tr key={v.vehicle_id} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-medium">{v.vehicle}</td><td className="px-3 py-2">{v.fuel_types.join(", ")}</td><td className="px-3 py-2">{v.quantity.toLocaleString()} {v.unit}</td><td className="px-3 py-2">{inr(v.cost)}</td>
                    <td className="px-3 py-2">{v.distance_km ? `${v.distance_km.toLocaleString()} km` : "-"}</td><td className="px-3 py-2">{v.efficiency != null ? `${v.efficiency} km/${v.unit}` : "-"}</td><td className="px-3 py-2">{v.cost_per_km != null ? inr(v.cost_per_km) : "-"}</td>
                    <td className="px-3 py-2">{v.high_expense && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">High expense</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sum.vehicles.length === 0 && <p className="py-6 text-center text-slate-500">No fuel records yet.</p>}
          </div>
          <p className="mt-2 text-xs text-slate-500">Efficiency is distance on completed trips divided by fuel used, for vehicles with one fuel type, wherever both are available.</p>
        </Card>
      )}

      <Card title="Fuel history">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-slate-500"><tr>{["Vehicle no.", "Fuel type", "Quantity", "Price per unit", "Date", "Total expenditure", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {recs.items.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium">{r.vehicle}</td><td className="px-3 py-2">{r.fuel_type}</td><td className="px-3 py-2">{r.quantity} {r.unit}</td><td className="px-3 py-2">{inr(r.price_per_unit)}</td>
                  <td className="px-3 py-2">{fmtDate(r.filled_on)}</td><td className="px-3 py-2 font-medium">{inr(r.total_cost)}</td>
                  <td className="px-3 py-2"><button onClick={() => remove(r)} className="rounded border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50">{del === r.id ? "Confirm delete" : "Delete"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {recs.items.length === 0 && <p className="py-6 text-center text-slate-500">No fuel records match. Use &quot;Add fuel record&quot; to add one.</p>}
        </div>
        <Pager page={page} pageSize={10} total={recs.total} onPage={setPage} />
      </Card>

      {drawer && <FuelDrawer init={drawer} vehicles={vehicles} meta={meta} onClose={() => setDrawer(null)} onDone={() => { setDrawer(null); setNotice("Fuel record saved."); load(); }} />}
    </div>
  );
}

function FuelDrawer({ init, vehicles, meta, onClose, onDone }) {
  const [f, setF] = useState(init);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickVehicle = (id) => { const v = vehicles.find((x) => String(x.id) === id); setF({ ...f, vehicle_id: id, fuel_type: v && meta.fuel_types.includes(v.fuel_type) ? v.fuel_type : f.fuel_type }); };
  const total = Number(f.quantity) * Number(f.price_per_unit);
  const save = async () => {
    setErr("");
    try { await api.post("/fuel/records", { vehicle_id: Number(f.vehicle_id), fuel_type: f.fuel_type, quantity: Number(f.quantity), price_per_unit: Number(f.price_per_unit), filled_on: f.filled_on }); onDone(); } catch (e) { setErr(errText(e)); }
  };
  const ok = f.vehicle_id && Number(f.quantity) > 0 && Number(f.price_per_unit) > 0 && f.filled_on;
  return (
    <Drawer title="Add fuel record" onClose={onClose}>
      <div className="space-y-4">
        <label className="block text-sm font-medium">Vehicle registration number <span className="text-red-600">*</span>
          <select className={field} value={f.vehicle_id} onChange={(e) => pickVehicle(e.target.value)}><option value="">Select vehicle</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number} ({v.vehicle_type}, {v.fuel_type})</option>)}</select>
        </label>
        <label className="block text-sm font-medium">Fuel type <span className="text-red-600">*</span><select className={field} value={f.fuel_type} onChange={set("fuel_type")}>{meta.fuel_types.map((x) => <option key={x}>{x}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Quantity ({meta.units[f.fuel_type] || "L"}) <span className="text-red-600">*</span><input type="number" min="0" step="0.01" className={field} value={f.quantity} onChange={set("quantity")} /></label>
          <label className="block text-sm font-medium">Price per {meta.units[f.fuel_type] || "L"} (&#8377;) <span className="text-red-600">*</span><input type="number" min="0" step="0.01" className={field} value={f.price_per_unit} onChange={set("price_per_unit")} /></label>
        </div>
        <label className="block text-sm font-medium">Refuelling date <span className="text-red-600">*</span><input type="date" max={todayIso()} className={field} value={f.filled_on} onChange={set("filled_on")} /></label>
        <div className="rounded-lg bg-slate-50 p-3 text-sm" aria-live="polite">Total expenditure: <b className="text-lg">{total > 0 ? inr(Math.round(total * 100) / 100) : "-"}</b><span className="block text-xs text-slate-500">Quantity multiplied by price per unit. The server works out the saved total again.</span></div>
        <p role="alert" className="min-h-5 text-sm text-red-600">{err}</p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button onClick={save} disabled={!ok} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Save record</button>
        </div>
      </div>
    </Drawer>
  );
}

export default function Fuel() {
  return <AppShell active="fuel" title="Fuel management" subtitle="Record fuel, track expenses and measure efficiency.">{() => <Content />}</AppShell>;
}
