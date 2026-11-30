"use client";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { MODE_COLOR, MODE_LABEL } from "../dashboard/ui";

// Draws one or more routes on an OpenStreetMap street map (free tiles; attribution required).
export default function RoutesMap({ routes, selected, cities = [], here = null, height = "h-[420px]" }) {
  const el = useRef(null);
  const map = useRef(null);
  const lf = useRef(null);
  const layers = useRef({});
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
    return () => { cancelled = true; if (m) m.remove(); map.current = null; layers.current = {}; setReady(false); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const L = lf.current, m = map.current, ls = layers.current;
    if (!ls.cities && cities.length) {
      ls.cities = L.layerGroup(cities.map((c) => L.circleMarker([c.lat, c.lng], { radius: 4, color: "#475569", weight: 1, fillOpacity: 0.8 }).bindTooltip(c.name, { direction: "right" }))).addTo(m);
    }
    if (ls.routes) ls.routes.remove();
    if (ls.here) ls.here.remove();
    const group = L.featureGroup();
    [...routes].sort((a, b) => (a.mode === selected) - (b.mode === selected)).forEach((r) => {
      const on = r.mode === selected;
      L.polyline(r.points, { color: MODE_COLOR[r.mode] || "#2563eb", weight: on ? 7 : 3, opacity: on ? 0.9 : 0.6, dashArray: on ? undefined : "6 6" })
        .bindTooltip(MODE_LABEL[r.mode] || r.mode, { sticky: true }).addTo(group);
    });
    group.addTo(m); ls.routes = group;
    if (here) ls.here = L.circleMarker(here, { radius: 8, color: "#fff", weight: 2, fillColor: "#2563eb", fillOpacity: 1 }).bindTooltip("Current position").addTo(m);
    const key = routes.map((r) => `${r.mode}:${r.points.length}:${r.points[0]}`).join("|");
    if (routes.length && ls.key !== key) { m.fitBounds(group.getBounds(), { padding: [30, 30] }); ls.key = key; }
  }, [ready, routes, selected, cities, here]);

  return <div ref={el} className={`relative z-0 ${height} w-full rounded-lg`} />;
}
