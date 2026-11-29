import { STATUS_COLOR } from "../dashboard/ui";

// Schematic map: simple lat/lng projection of the simulated hubs. Swap for Google Maps when you have an API key.
const X = (lng) => (lng - 72) * 38.4 + 20;
const Y = (lat) => (22 - lat) * 40 + 20;

export default function TrackMap({ cities, trips }) {
  return (
    <svg viewBox="0 0 500 520" className="w-full rounded-lg bg-sky-50" role="img" aria-label="Live fleet map">
      {cities.map((c) => (
        <g key={c.name}>
          <circle cx={X(c.lng)} cy={Y(c.lat)} r="3" fill="#64748b" />
          <text x={X(c.lng) + 5} y={Y(c.lat) + 3} fontSize="9" fill="#475569">{c.name}</text>
        </g>
      ))}
      {trips.map((t) => (
        <polyline key={`r${t.trip_id}`} points={t.points.map((p) => `${X(p[1])},${Y(p[0])}`).join(" ")} fill="none"
          stroke={STATUS_COLOR[t.status] || "#2563eb"} strokeWidth="2" strokeDasharray="5 4" opacity="0.6" />
      ))}
      {trips.map((t) => (
        <g key={`v${t.trip_id}`} style={{ transform: `translate(${X(t.lng)}px, ${Y(t.lat)}px)`, transition: "transform 2s linear" }}>
          <g transform={`rotate(${t.heading || 0})`}>
            <g fill={STATUS_COLOR[t.status] || "#2563eb"} stroke="#fff" strokeWidth="1.2">
              <rect x="-5" y="-3" width="10" height="14" rx="2" />
              <rect x="-4" y="-12" width="8" height="8" rx="2.5" />
            </g>
          </g>
          <text y="-16" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0f172a">{t.vehicle_reg}</text>
        </g>
      ))}
    </svg>
  );
}
