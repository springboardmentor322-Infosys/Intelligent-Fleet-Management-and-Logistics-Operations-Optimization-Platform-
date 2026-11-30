"use client";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "../dashboard/ui";

const Empty = () => <p className="grid h-52 place-items-center text-sm text-slate-500">No fuel records for the selected filters.</p>;
const axis = { fontSize: 12 };

// Fuel consumption, vehicle-wise expense and efficiency (Recharts).
export default function FuelCharts({ s }) {
  const v = s.vehicles;
  const qty = v.map((x) => ({ name: x.vehicle, quantity: x.quantity }));
  const cost = v.map((x) => ({ name: x.vehicle, cost: x.cost, high: x.high_expense }));
  const eff = v.filter((x) => x.efficiency != null).map((x) => ({ name: x.vehicle, efficiency: x.efficiency }));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Fuel consumption by vehicle">
        {qty.length === 0 ? <Empty /> : <div role="img" aria-label="Fuel quantity by vehicle"><ResponsiveContainer width="100%" height={240}><BarChart data={qty}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis tick={axis} /><Tooltip /><Bar dataKey="quantity" name="Quantity" fill="#2563eb" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}
      </Card>
      <Card title="Fuel expense by vehicle">
        {cost.length === 0 ? <Empty /> : <div role="img" aria-label="Fuel expense by vehicle"><ResponsiveContainer width="100%" height={240}><BarChart data={cost}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis tick={axis} /><Tooltip formatter={(x) => `₹${Number(x).toLocaleString("en-IN")}`} />
          <Bar dataKey="cost" name="Expense" radius={[6, 6, 0, 0]}>{cost.map((x) => <Cell key={x.name} fill={x.high ? "#dc2626" : "#16a34a"} />)}</Bar></BarChart></ResponsiveContainer></div>}
        <p className="mt-1 text-xs text-slate-500">Red bars are well above the fleet average.</p>
      </Card>
      <Card title="Fuel efficiency (km per unit of fuel)">
        {eff.length === 0 ? <p className="grid h-52 place-items-center text-center text-sm text-slate-500">Efficiency needs completed trips and fuel records for the same vehicle and period.</p>
          : <div role="img" aria-label="Fuel efficiency by vehicle"><ResponsiveContainer width="100%" height={240}><BarChart data={eff}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis tick={axis} /><Tooltip /><Bar dataKey="efficiency" name="km per unit" fill="#7c3aed" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}
      </Card>
      <Card title="Monthly fuel cost and quantity">
        {s.by_month.length === 0 ? <Empty /> : <div role="img" aria-label="Fuel by month"><ResponsiveContainer width="100%" height={240}><BarChart data={s.by_month}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" tick={axis} /><YAxis tick={axis} /><Tooltip /><Legend />
          <Bar dataKey="cost" name="Cost (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} /><Bar dataKey="quantity" name="Quantity" fill="#2563eb" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>}
      </Card>
    </div>
  );
}
