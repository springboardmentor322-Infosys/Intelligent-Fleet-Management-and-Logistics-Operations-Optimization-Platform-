"use client";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { SOURCE_LABEL, STATUS_COLOR } from "../dashboard/ui";

const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const when = (s) => (s ? new Date(s).toLocaleTimeString() : "-");

// Top-down truck: cab at the top, trailer below. It is turned to the direction of travel by CSS.
const truck = (color) => `<svg class="veh-icon" viewBox="0 0 24 30" width="26" height="32" aria-hidden="true"><g class="veh-fill" style="fill:${color}" stroke="#fff" stroke-width="1.4"><rect x="6" y="11" width="12" height="18" rx="2"/><rect x="7" y="1" width="10" height="9" rx="3"/></g><rect x="8.5" y="3" width="7" height="3" rx="1" fill="#fff" opacity=".9"/></svg>`;
const icon = (L, color, reg, cls = "veh") => L.divIcon({ className: cls, html: `<div class="veh-box">${truck(color)}</div><b>${safe(reg)}</b>`, iconSize: [0, 0] });
const popup = (t) => `<b>${safe(t.vehicle_reg)}</b><br>${safe(t.tracking_code)}: ${safe(t.origin)} to ${safe(t.destination)}<br>Speed ${safe(t.speed)} km/h<br>Updated ${when(t.updated_at)}<br><i>${safe(SOURCE_LABEL[t.source || t.tracking_mode])}</i>${t.stale ? "<br><b style='color:#b91c1c'>No recent signal from the tracker</b>" : ""}`;

// Street map: Leaflet + OpenStreetMap tiles (free, attribution required; fine for a demo, see OSM's tile usage policy for production).
export default function LiveMap({ cities, trips, parked = [] }) {
  const el = useRef(null);
  const map = useRef(null);
  const lf = useRef(null);
  const layers = useRef({ trips: {}, cities: null, parked: null, fitted: false });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false, m;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      m = L.map(el.current).setView([16.5, 78.5], 6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(m);
      lf.current = L; map.current = m; setReady(true);
    })();
    return () => { cancelled = true; if (m) m.remove(); map.current = null; layers.current = { trips: {}, cities: null, parked: null, fitted: false }; setReady(false); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const L = lf.current, m = map.current, ls = layers.current;
    if (!ls.cities && cities.length) {
      ls.cities = L.layerGroup(cities.map((c) => L.circleMarker([c.lat, c.lng], { radius: 4, color: "#475569", weight: 1, fillOpacity: 0.8 }).bindTooltip(c.name, { direction: "right" }))).addTo(m);
    }
    if (ls.parked) ls.parked.remove();
    ls.parked = L.layerGroup(parked.map((p) => L.marker([p.lat, p.lng], { icon: icon(L, "#94a3b8", p.vehicle_reg, "veh parked") })
      .bindPopup(`<b>${safe(p.vehicle_reg)}</b><br>Last known position, ${when(p.recorded_at)}<br><i>${safe(SOURCE_LABEL[p.source] || p.source)}</i>`))).addTo(m);

    const ids = new Set(trips.map((t) => String(t.trip_id)));
    Object.keys(ls.trips).forEach((id) => { if (!ids.has(id)) { ls.trips[id].forEach((x) => x.remove()); delete ls.trips[id]; } });
    trips.forEach((t) => {
      const color = t.color || STATUS_COLOR[t.status] || "#2563eb"; // pages may colour by something else, such as driver status
      let g = ls.trips[t.trip_id];
      if (!g) {
        const line = L.polyline(t.points, { color, weight: 3, dashArray: "6 6", opacity: 0.7 }).addTo(m);
        const mk = L.marker([t.lat, t.lng], { icon: icon(L, color, t.vehicle_reg) }).bindPopup(popup(t)).addTo(m);
        g = ls.trips[t.trip_id] = [line, mk];
        if (!ls.fitted) { m.fitBounds(line.getBounds(), { padding: [40, 40] }); ls.fitted = true; }
      }
      g[0].setStyle({ color });
      g[1].setLatLng([t.lat, t.lng]);
      g[1].getPopup()?.setContent(popup(t));
      const node = g[1].getElement();
      if (node) {
        const fill = node.querySelector(".veh-fill"), svg = node.querySelector(".veh-icon");
        if (fill) fill.style.fill = color;
        if (svg) svg.style.transform = `rotate(${t.heading || 0}deg)`;
        node.style.opacity = t.stale ? "0.5" : "1";
      }
    });
  }, [ready, cities, trips, parked]);

  return <div ref={el} className="relative z-0 h-[520px] w-full rounded-lg" />;
}
