import { Card, Chip, fmtDT, tripCode } from "./ui";

// Live operations panel: refreshed by the dashboard every few seconds.
export default function LiveOps({ live }) {
  if (!live) return null;
  const s = live.shipments;
  const tiles = [["Trips on the road", live.trips_on_road, ""], ["Shipments in transit", s.in_transit, "text-blue-700"],
    ["Delayed", s.delayed, s.delayed ? "text-red-700" : ""], ["Delivered, last 24 h", s.delivered_24h, "text-green-700"]];
  return (
    <section aria-label="Live operations" className="space-y-4">
      <p className="flex items-center gap-2 text-sm text-slate-500"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-green-500" />Live operations, refreshed every few seconds</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([label, n, tone]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className={`text-3xl font-bold ${tone}`}>{n}</p></div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="On the road now">
          {live.trips.length === 0 && <p className="text-sm text-slate-500">No trips are running.</p>}
          <ul className="space-y-3">
            {live.trips.map((t) => (
              <li key={t.id} className="text-sm">
                <div className="flex items-center justify-between"><a href={`/trips/${t.id}`} className="font-semibold text-blue-700 hover:underline">{tripCode(t.id)} {t.tracking_code}</a><Chip s={t.status} /></div>
                <p className="text-slate-500">{t.origin} to {t.destination} - {t.vehicle}, {t.driver}</p>
                <div className="my-1 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-blue-500 transition-all" style={{ width: `${Math.round(t.progress * 100)}%` }} /></div>
                <p className="text-slate-600">{Math.round(t.progress * 100)}% - ETA {fmtDT(t.eta)}</p>
              </li>
            ))}
          </ul>
        </Card>
        {live.events.length > 0 && (
          <Card title="Recent activity">
            <ul className="space-y-2 text-sm">
              {live.events.map((e, i) => (
                <li key={i}><span className="text-slate-400">{fmtDT(e.created_at)}</span> <a href={`/shipments/${e.shipment_id}`} className="font-semibold text-blue-700 hover:underline">{e.tracking_code}</a> <Chip s={e.status} /><br /><span className="text-slate-600">{e.note}</span></li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </section>
  );
}
