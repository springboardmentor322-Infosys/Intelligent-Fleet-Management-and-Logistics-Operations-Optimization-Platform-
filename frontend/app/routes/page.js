"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, errText, field, hm, MODE_COLOR, MODE_LABEL } from "../dashboard/ui";

const RoutesMap = dynamic(() => import("../_components/RoutesMap"), { ssr: false, loading: () => <p className="p-6 text-slate-500">Loading map...</p> });
const MODES = ["shortest", "fastest", "traffic_avoidance", "fuel_efficient"];

function Content() {
  const [cities, setCities] = useState([]);
  const [f, setF] = useState({ origin: "", destination: "", start: "" });
  const [options, setOptions] = useState([]);
  const [sel, setSel] = useState("fastest");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/locations").then((r) => { setCities(r.data); setF((p) => ({ ...p, origin: r.data[0]?.name || "", destination: r.data[1]?.name || "" })); }).catch(() => {});
  }, []);

  const calculate = async () => {
    setError(""); setBusy(true);
    try {
      const { data } = await api.post("/routes/plan", { origin: f.origin, destination: f.destination, depart_at: f.start ? new Date(f.start).toISOString() : undefined });
      setOptions(data); setSel("fastest");
    } catch (e) { setError(errText(e)); setOptions([]); }
    setBusy(false);
  };
  const swap = () => { setF({ ...f, origin: f.destination, destination: f.origin }); setOptions([]); };
  const byMode = Object.fromEntries(options.map((o) => [o.mode, o]));
  const chosen = byMode[sel];

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card title="Routes on the map" className="lg:col-span-2">
        {options.length > 0 ? <RoutesMap routes={options} selected={sel} cities={cities} /> : <div className="grid h-[420px] place-items-center rounded-lg bg-slate-50 text-sm text-slate-500">Choose two cities and press Calculate Route to see the options on the map.</div>}
        {chosen && <p className="mt-3 text-sm">Selected: <b>{MODE_LABEL[chosen.mode]}</b>, {chosen.distance_km} km in about {hm(chosen.duration_min)}. To use it, schedule a trip from the Trips page.</p>}
      </Card>
      <Card title="Route options">
        <div className="space-y-3">
          <label className="block text-sm font-medium">From<select className={field} value={f.origin} onChange={(e) => { setF({ ...f, origin: e.target.value }); setOptions([]); }}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
          <div className="text-center"><button onClick={swap} className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50" aria-label="Swap origin and destination">Swap</button></div>
          <label className="block text-sm font-medium">To<select className={field} value={f.destination} onChange={(e) => { setF({ ...f, destination: e.target.value }); setOptions([]); }}>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
          <label className="block text-sm font-medium">Departure (blank = now)<input type="datetime-local" className={field} value={f.start} onChange={(e) => { setF({ ...f, start: e.target.value }); setOptions([]); }} /></label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Route type</legend>
            {MODES.map((m) => {
              const o = byMode[m];
              return (
                <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${sel === m ? "border-blue-600 bg-blue-50" : "border-slate-200"}`}>
                  <input type="radio" name="mode" className="mt-1" checked={sel === m} onChange={() => setSel(m)} />
                  <span><b className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full" style={{ background: MODE_COLOR[m] }} />{MODE_LABEL[m]}</b>
                    <span className="block text-slate-600">{o ? `${o.distance_km} km | ${hm(o.duration_min)} | ${o.fuel_l} L` : "Press Calculate Route"}</span></span>
                </label>
              );
            })}
          </fieldset>
          <p role="alert" className="min-h-5 text-sm text-red-600">{error}</p>
          <button onClick={calculate} disabled={busy || f.origin === f.destination} className="w-full rounded-lg bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{busy ? "Calculating..." : "Calculate Route"}</button>
          <p className="text-xs text-slate-500">Distances and times come from the app&apos;s own road model. Traffic is estimated from the time of day, not live traffic data.</p>
        </div>
      </Card>
    </div>
  );
}

export default function Routes() {
  return <AppShell active="routes" title="Route optimization" subtitle="Compare shortest, fastest, traffic-avoidance and fuel-efficient routes.">{() => <Content />}</AppShell>;
}
