"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import TrackMap from "../_components/TrackMap";
import { bearing, Card, Chip, fmtDT, routeHeading, SOURCE_LABEL } from "../dashboard/ui";

const LiveMap = dynamic(() => import("../_components/LiveMap"), { ssr: false, loading: () => <p className="p-6 text-slate-500">Loading map...</p> });

function Live() {
  const [cities, setCities] = useState([]);
  const [trips, setTrips] = useState({});
  const [parked, setParked] = useState([]);
  const [online, setOnline] = useState(false);
  const [feed, setFeed] = useState([]);
  const [log, setLog] = useState([]);
  const [cfg, setCfg] = useState({ sim: 1, delay: 0.1 });
  const [view, setView] = useState("street");
  const [q, setQ] = useState("");
  const last = useRef({});    // trip_id -> last shipment status we have seen
  const lastLog = useRef({}); // trip_id -> when we last wrote a line in the live log
  const regs = useRef({});    // trip_id -> vehicle registration

  const loadParked = useCallback(() => { api.get("/tracking/latest").then((r) => setParked(r.data)).catch(() => {}); }, []);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/tracking/live");
      const next = {};
      data.trips.forEach((t) => { next[t.trip_id] = { ...t, heading: routeHeading(t.points, t.lat, t.lng) }; last.current[t.trip_id] = t.status; regs.current[t.trip_id] = t.vehicle_reg; });
      setTrips(next); setCfg({ sim: data.sim_speed, delay: data.delay_threshold });
    } catch {}
    loadParked();
  }, [loadParked]);

  useEffect(() => { api.get("/locations").then((r) => setCities(r.data)).catch(() => {}); load(); }, [load]);

  useEffect(() => {
    let ws, timer, closed = false;
    const connect = () => {
      const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/^http/, "ws");
      ws = new WebSocket(`${base}/ws/tracking?token=${encodeURIComponent(localStorage.getItem("token") || "")}`);
      ws.onopen = () => { setOnline(true); load(); };
      ws.onclose = () => { setOnline(false); if (!closed) timer = setTimeout(connect, 3000); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "ended") { delete last.current[m.trip_id]; setTrips((p) => { const n = { ...p }; delete n[m.trip_id]; return n; }); loadParked(); return; }
        if (m.type === "vehicle") { // a tracked vehicle that is not on a trip: update its last known position
          setParked((p) => [...p.filter((x) => x.vehicle_id !== m.vehicle_id), { vehicle_id: m.vehicle_id, vehicle_reg: m.vehicle_reg, lat: m.lat, lng: m.lng, source: m.source, recorded_at: m.updated_at }]);
          return;
        }
        if (m.type !== "update") return;
        if (!(m.trip_id in last.current)) { load(); return; }
        setTrips((p) => {
          const c = p[m.trip_id];
          if (!c) return p;
          const moved = Math.abs(m.lat - c.lat) + Math.abs(m.lng - c.lng) > 0.0002; // turn the icon only when the vehicle really moved
          return { ...p, [m.trip_id]: { ...c, ...m, stale: false, heading: moved ? bearing(c.lat, c.lng, m.lat, m.lng) : c.heading } };
        });
        const now = Date.now();
        if (now - (lastLog.current[m.trip_id] || 0) >= 4000) {
          lastLog.current[m.trip_id] = now;
          setLog((l) => [{ at: new Date(), reg: regs.current[m.trip_id] || m.tracking_code, speed: m.speed }, ...l].slice(0, 8));
        }
        if (last.current[m.trip_id] !== m.status) {
          last.current[m.trip_id] = m.status;
          setFeed((f) => [{ at: new Date(), text: `${m.tracking_code}: ${m.status}` }, ...f].slice(0, 8));
        }
      };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); ws && ws.close(); };
  }, [load, loadParked]);

  const needle = q.trim().toLowerCase();
  const list = Object.values(trips).filter((t) => !needle || [t.vehicle_reg, t.tracking_code, t.driver, t.origin, t.destination].some((x) => String(x).toLowerCase().includes(needle)));
  const onRoad = new Set(Object.values(trips).map((t) => t.vehicle_id));
  const idle = parked.filter((p) => !onRoad.has(p.vehicle_id) && (!needle || p.vehicle_reg.toLowerCase().includes(needle)));
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Fleet map" className="lg:col-span-2">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vehicle, shipment or location..." aria-label="Search vehicle, shipment or location"
            className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200" />
          <div className="mb-3 flex gap-2 text-sm">
            {[["street", "Street map"], ["simple", "Simple map (works offline)"]].map(([k, label]) => (
              <button key={k} onClick={() => setView(k)} aria-pressed={view === k}
                className={`rounded-full border px-3 py-1 ${view === k ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 hover:bg-slate-50"}`}>{label}</button>
            ))}
          </div>
          {view === "street" ? <LiveMap cities={cities} trips={list} parked={idle} /> : <TrackMap cities={cities} trips={list} />}
          <p className="mt-3 text-xs text-slate-500">
            Click a vehicle for its speed, trip and last update. Positions marked &quot;Simulated test data&quot; are generated by the demo simulator, not real vehicles.
            Grey dots are last known positions of vehicles that are not on a trip.
            {cfg.sim > 1 && ` Simulated trips run on a demo clock: 1 second here is ${Math.round(cfg.sim / 60)} minutes on the road. Phone GPS trips run in real time.`}
            {` A shipment is marked Delayed when its ETA slips more than ${Math.round(cfg.delay * 100)}% past the planned trip time.`}
          </p>
        </Card>
        <div className="space-y-5">
          <Card title="Live Tracking">
            <p className="mb-3 flex items-center gap-2 text-sm font-medium">
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${online ? "bg-green-500" : "bg-amber-500"}`} />{online ? "Connected" : "Reconnecting..."}
            </p>
            {log.length === 0 && <p className="text-sm text-slate-500">Location updates appear here as vehicles report them.</p>}
            <ul className="space-y-1 text-sm">{log.map((l, i) => <li key={i} className="flex justify-between"><span className="text-slate-400">{l.at.toLocaleTimeString()}</span><b>{l.reg}</b><span>{l.speed} km/h</span></li>)}</ul>
          </Card>
          <Card title={`On the road (${list.length})`}>
            {list.length === 0 && <p className="text-sm text-slate-500">{needle ? "No vehicle matches your search." : "No vehicles are moving. Schedule a trip from the Trips page."}</p>}
            <ul className="space-y-4">
              {list.map((t) => (
                <li key={t.trip_id} className="text-sm">
                  <div className="flex items-center justify-between"><a href={`/trips/${t.trip_id}`} className="font-bold text-blue-700 hover:underline">{t.tracking_code}</a><Chip s={t.status} /></div>
                  <p className="text-slate-500">{t.origin} to {t.destination} - {t.vehicle_reg}, {t.driver}</p>
                  <p className="text-xs text-slate-500">{SOURCE_LABEL[t.source || t.tracking_mode]}{t.stale ? " - no recent signal" : ""}</p>
                  <div className="my-1 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-blue-500 transition-all" style={{ width: `${Math.round(t.progress * 100)}%` }} /></div>
                  <p className="text-slate-600">{Math.round(t.progress * 100)}% - {t.speed} km/h - ETA {fmtDT(t.eta)}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Status changes">
            {feed.length === 0 && <p className="text-sm text-slate-500">Status changes appear here as they happen.</p>}
            <ul className="space-y-1 text-sm">{feed.map((f, i) => <li key={i}><span className="text-slate-400">{f.at.toLocaleTimeString()}</span> {f.text}</li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function Tracking() {
  return <AppShell active="tracking" title="GPS and live tracking" subtitle="Vehicle positions, speed and ETA update in real time over a WebSocket.">{() => <Live />}</AppShell>;
}
