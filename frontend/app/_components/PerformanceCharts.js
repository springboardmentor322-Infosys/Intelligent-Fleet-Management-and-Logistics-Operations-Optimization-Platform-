"use client";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, inr } from "../dashboard/ui";

const Empty = () => <p className="grid h-60 place-items-center text-sm text-slate-500">No data for the selected filters.</p>;
const axis = { fontSize: 12 };

// Charts for the fleet performance dashboard (Recharts).
export default function PerformanceCharts({ d }) {
  const t = d.trip_performance, fl = d.fleet, mt = d.maintenance;
  const tripData = [["Completed", t.completed, "#16a34a"], ["Ongoing", t.ongoing, "#2563eb"], ["Delayed", t.delayed, "#dc2626"], ["Cancelled", t.cancelled, "#94a3b8"]].map(([name, value, color]) => ({ name, value, color }));
  const util = [["Active", fl.active, "#2563eb"], ["Available", fl.available, "#16a34a"], ["Under maintenance", fl.maintenance, "#f59e0b"]].map(([name, value, color]) => ({ name, value, color }));
  const drivers = d.driver_performance.slice(0, 8).map((p) => ({ name: p.driver, "Completed trips": p.completed_trips, "Successful deliveries": p.deliveries, "Delayed deliveries": p.delayed_deliveries }));
  const maint = [["Completed", mt.completed, "#16a34a"], ["Pending", mt.pending, "#2563eb"], ["Overdue", mt.overdue, "#dc2626"]].map(([name, value, color]) => ({ name, value, color }));
  const dist = d.vehicle_distance.slice(0, 10).map((v) => ({ name: v.vehicle, km: v.distance_km }));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Trip performance">
        {t.total === 0 ? <Empty /> : (
          <div role="img" aria-label="Trips by status"><ResponsiveContainer width="100%" height={260}><BarChart data={tripData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis allowDecimals={false} tick={axis} /><Tooltip />
            <Bar dataKey="value" name="Trips" radius={[6, 6, 0, 0]}>{tripData.map((x) => <Cell key={x.name} fill={x.color} />)}</Bar></BarChart></ResponsiveContainer></div>
        )}
      </Card>
      <Card title="Vehicle utilisation">
        {fl.total === 0 ? <Empty /> : (
          <div className="flex flex-wrap items-center gap-4" role="img" aria-label="Vehicles by use">
            <div className="h-60 w-60"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={util} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>{util.map((x) => <Cell key={x.name} fill={x.color} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
            <ul className="space-y-1.5 text-sm">
              {util.map((x) => <li key={x.name} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: x.color }} />{x.name}<b className="ml-2">{x.value}</b><span className="text-slate-500">({fl.total ? Math.round((100 * x.value) / fl.total) : 0}%)</span></li>)}
              <li className="pt-2 text-slate-600">Utilisation of the operational fleet: <b>{fl.utilisation_pct}%</b></li>
            </ul>
          </div>
        )}
      </Card>
      <Card title="Driver performance" className="lg:col-span-2">
        {drivers.length === 0 ? <Empty /> : (
          <div role="img" aria-label="Driver performance"><ResponsiveContainer width="100%" height={300}><BarChart data={drivers}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis allowDecimals={false} tick={axis} /><Tooltip /><Legend />
            <Bar dataKey="Completed trips" fill="#2563eb" radius={[4, 4, 0, 0]} /><Bar dataKey="Successful deliveries" fill="#16a34a" radius={[4, 4, 0, 0]} /><Bar dataKey="Delayed deliveries" fill="#dc2626" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        )}
      </Card>
      <Card title="Maintenance analytics">
        <p className="mb-2 text-sm text-slate-600">Maintenance expense (completed): <b>{inr(mt.expense)}</b>. Estimated cost of pending work: <b>{inr(mt.pending_estimate)}</b>.</p>
        {mt.completed + mt.pending + mt.overdue === 0 ? <Empty /> : (
          <div role="img" aria-label="Maintenance by status"><ResponsiveContainer width="100%" height={220}><BarChart data={maint}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis allowDecimals={false} tick={axis} /><Tooltip />
            <Bar dataKey="value" name="Records" radius={[6, 6, 0, 0]}>{maint.map((x) => <Cell key={x.name} fill={x.color} />)}</Bar></BarChart></ResponsiveContainer></div>
        )}
      </Card>
      <Card title="Distance travelled">
        <p className="mb-2 text-sm text-slate-600">Total distance covered by the fleet: <b>{d.total_distance_km.toLocaleString()} km</b></p>
        {dist.length === 0 ? <Empty /> : (
          <div role="img" aria-label="Distance by vehicle"><ResponsiveContainer width="100%" height={220}><BarChart data={dist}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis tick={axis} /><Tooltip formatter={(v) => `${v} km`} />
            <Bar dataKey="km" name="Distance (km)" fill="#7c3aed" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>
        )}
      </Card>
    </div>
  );
}
