"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import AppShell from "../_components/AppShell";
import { Card, Chip, errText, field, fmtDT, hm, SOURCE_LABEL } from "../dashboard/ui";

// Sends this phone's position to the server every few seconds while the driver keeps the page open.
function GpsShare({ tripId }) {
  const [on, setOn] = useState(false);
  const [info, setInfo] = useState("");
  const watch = useRef(null);
  const latest = useRef(null); // newest fix from the phone; sent at most every 3 seconds, never dropped
  const timer = useRef(null);
  const lastSent = useRef(0);

  const send = useCallback(() => {
    timer.current = null;
    const pos = latest.current;
    if (!pos) return;
    lastSent.current = Date.now();
    const { latitude, longitude, speed, accuracy } = pos.coords;
    api.post(`/trips/${tripId}/position`, { lat: latitude, lng: longitude, speed_kmh: speed ? speed * 3.6 : 0, recorded_at: new Date(pos.timestamp).toISOString() })
      .then(() => setInfo(`Sent ${latitude.toFixed(4)}, ${longitude.toFixed(4)} at ${new Date().toLocaleTimeString()} (accuracy about ${Math.round(accuracy)} m).`))
      .catch((e) => setInfo(errText(e)));
  }, [tripId]);

  const stop = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    clearTimeout(timer.current);
    watch.current = null; timer.current = null; setOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = () => {
    if (!navigator.geolocation) { setInfo("This browser does not support location."); return; }
    setInfo("Waiting for a GPS fix..."); setOn(true);
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        latest.current = pos;
        if (timer.current === null) timer.current = setTimeout(send, Math.max(0, 3000 - (Date.now() - lastSent.current)));
      },
      (err) => { setInfo(err.code === 1 ? "Location permission was denied. Allow it in the browser settings, then try again." : "Could not get a GPS fix."); stop(); },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
    );
  };

  return (
    <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
      <button onClick={on ? stop : start} className={`rounded-lg px-4 py-2 font-semibold ${on ? "border border-slate-300" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
        {on ? "Stop sharing location" : "Share my location"}
      </button>
      <p className="mt-2 text-slate-600" role="status">{info || "Keep this page open with the screen on while you drive. Needs HTTPS (or localhost)."}</p>
    </div>
  );
}

function ProfileForm({ onDone }) {
  const [f, setF] = useState({ license_number: "", license_expiry: "" });
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    try { await api.post("/auth/driver-profile", { license_number: f.license_number, license_expiry: f.license_expiry || undefined }); onDone(); }
    catch (e) { setErr(errText(e)); }
  };
  return (
    <Card title="Complete your driver profile">
      <p className="mb-3 text-sm text-slate-600">Dispatchers can only assign trips to drivers who have a license on file. Enter your license details so you appear in the drivers list.</p>
      <label className="block max-w-sm text-sm font-medium">Driving license number<input className={field} value={f.license_number} onChange={(e) => setF({ ...f, license_number: e.target.value })} /></label>
      <label className="mt-3 block max-w-sm text-sm font-medium">License expiry (optional)<input type="date" className={field} value={f.license_expiry} onChange={(e) => setF({ ...f, license_expiry: e.target.value })} /></label>
      <p role="alert" className="mt-2 min-h-5 text-sm text-red-600">{err}</p>
      <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Save profile</button>
    </Card>
  );
}

function Content() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(null);
  const [cardErr, setCardErr] = useState(null); // { id, text } shown right under the button that failed
  const load = useCallback(() => api.get("/me/trips").then((r) => setData(r.data)).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);
  const act = async (id, action) => {
    setError(""); setCardErr(null); setBusy(id);
    try { await api.post(`/trips/${id}/driver/${action}`); setConfirm(null); await load(); }
    catch (e) { setCardErr({ id, text: errText(e) }); setConfirm(null); }
    setBusy(null);
  };

  if (!data) return <p className="text-slate-500">{error || "Loading..."}</p>;
  if (!data.linked) return <ProfileForm onDone={load} />;
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {data.trips.length === 0 && <Card title="No trips yet"><p className="text-sm text-slate-500">Trips scheduled for you will show up here.</p></Card>}
      {data.trips.map((t) => (
        <Card key={t.id} title={`${t.tracking_code}: ${t.origin} to ${t.destination}`}>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Chip s={t.status} />
            <span>{t.cargo}, {t.weight_kg.toLocaleString()} kg</span>
            <span className="text-slate-500">Vehicle {t.vehicle} - {t.distance_km} km - planned {hm(t.duration_min)}</span>
            <span className="text-slate-500">{SOURCE_LABEL[t.tracking_mode]}</span>
          </div>
          {t.status === "Scheduled" && (
            <div className="mt-3">
              <p className="mb-2 text-sm text-slate-600">Scheduled for {fmtDT(t.scheduled_start)}.</p>
              <button onClick={() => act(t.id, "start")} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Picked up, start trip</button>
            </div>
          )}
          {t.status === "In Progress" && (
            <div className="mt-3">
              <div className="mb-1 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-blue-500 transition-all" style={{ width: `${Math.round(t.progress * 100)}%` }} /></div>
              <p className="text-sm text-slate-600">{Math.round(t.progress * 100)}% done - about {t.remaining_km} km to go - ETA {fmtDT(t.eta)}</p>
              {t.remaining_km < 2 && <p className="mt-1 text-sm font-medium text-green-700">You are at the destination.</p>}
              {t.tracking_mode === "gps" && <GpsShare tripId={t.id} />}
              {t.tracking_mode === "device" && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">This trip is tracked by the GPS tracker fitted in the vehicle. You do not need to share your phone&apos;s location.</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button onClick={() => (confirm === t.id ? act(t.id, "deliver") : setConfirm(t.id))} disabled={busy === t.id}
                  className="rounded-lg border border-green-600 px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60">
                  {busy === t.id ? "Saving..." : confirm === t.id ? "Confirm: delivered" : "Mark delivered"}
                </button>
                {confirm === t.id && busy !== t.id && <button onClick={() => setConfirm(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Not yet</button>}
              </div>
              {cardErr?.id === t.id && <p role="alert" className="mt-2 text-sm text-red-600">{cardErr.text}</p>}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

export default function MyTrips() {
  return <AppShell active="my-trips" title="My trips" subtitle="Your assigned trips. Start a trip when you pick up the load, share your location, and confirm delivery.">{() => <Content />}</AppShell>;
}
