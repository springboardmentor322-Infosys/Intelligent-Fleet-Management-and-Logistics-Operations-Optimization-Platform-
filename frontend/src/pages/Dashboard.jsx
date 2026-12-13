import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Truck, 
  Package, 
  Fuel, 
  Activity, 
  Clock, 
  ArrowUpRight, 
  CheckCircle2, 
  AlertTriangle, 
  Plus, 
  TrendingUp,
  MapPin,
  ChevronRight
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  Tooltip, 
  BarChart, 
  Bar, 
  PieChart, 
  Pie, 
  Cell 
} from 'recharts';
import StatCard from '../components/StatCard';
import MapView from '../components/MapView';
import api from '../services/api';

const STATUS_COLORS = {
  'Created': '#94a3b8',
  'Assigned': '#3b82f6',
  'In Transit': '#0284c7',
  'Delayed': '#f43f5e',
  'Delivered': '#10b981',
  'Cancelled': '#64748b'
};

export default function Dashboard() {
  const navigate = useNavigate();
  const [kpiData, setKpiData] = useState(null);
  const [fuelTrends, setFuelTrends] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [deliveryMetrics, setDeliveryMetrics] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        const [kpiRes, fuelRes, shipRes, vehRes, delRes] = await Promise.all([
          api.get('/api/analytics/dashboard-kpis'),
          api.get('/api/analytics/fuel-trends'),
          api.get('/api/shipments'),
          api.get('/api/vehicles'),
          api.get('/api/analytics/delivery-metrics')
        ]);
        setKpiData(kpiRes.data);
        setFuelTrends(fuelRes.data);
        setShipments(shipRes.data);
        setVehicles(vehRes.data);
        setDeliveryMetrics(delRes.data);
      } catch (err) {
        console.error("Dashboard data load error:", err);
      } finally {
        setLoading(false);
      }
    }
    loadDashboardData();
  }, []);

  if (loading) {
    return (
      <div className="h-96 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-semibold text-slate-500">Loading Fleet Operations Intelligence...</span>
        </div>
      </div>
    );
  }

  const fleet = kpiData?.fleet || {};
  const logistics = kpiData?.logistics || {};
  const drivers = kpiData?.drivers || {};

  return (
    <div className="space-y-6">
      {/* Top Header & Fast Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Operations Dashboard</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Real-time fleet telematics, delivery logistics, and operational health.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button 
            onClick={() => navigate('/shipments')}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5"
          >
            <Package size={16} className="text-blue-600" />
            <span>Manage Shipments</span>
          </button>
          <button 
            onClick={() => navigate('/live-tracking')}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/30 transition-all flex items-center gap-1.5"
          >
            <MapPin size={16} />
            <span>Live Map View</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Fleet Units"
          value={`${fleet.active_vehicles || 0} / ${fleet.total_vehicles || 0}`}
          subValue={`${fleet.available_vehicles || 0} available &bull; ${fleet.maintenance_vehicles || 0} in maintenance`}
          trend={{ value: '12% this week', isPositive: true }}
          icon={Truck}
          iconColor="text-blue-600"
          iconBg="bg-blue-50"
        />

        <StatCard
          title="Fleet Utilization Rate"
          value={`${fleet.utilization_rate || 0}%`}
          subValue="Optimal target benchmark: > 75%"
          trend={{ value: '+4.2%', isPositive: true }}
          icon={Activity}
          iconColor="text-emerald-600"
          iconBg="bg-emerald-50"
        />

        <StatCard
          title="Consignments In Transit"
          value={logistics.in_transit || 0}
          subValue={`${logistics.delivered || 0} delivered &bull; ${logistics.delayed || 0} delayed`}
          trend={{ value: `${logistics.on_time_delivery_rate || 0}% on-time`, isPositive: true }}
          icon={Package}
          iconColor="text-indigo-600"
          iconBg="bg-indigo-50"
        />

        <StatCard
          title="Fleet Average Fuel"
          value={`${fleet.average_fuel_level || 0}%`}
          subValue="Across all active transport corridors"
          trend={{ value: '-2.1% consumption', isPositive: true }}
          icon={Fuel}
          iconColor="text-amber-600"
          iconBg="bg-amber-50"
        />
      </div>

      {/* Real-time Map & Delivery Health Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Vector Map Overview (2 Cols) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Logistics Corridors &amp; Telematics</h2>
              <p className="text-xs text-slate-500">Real-time GPS coordinate stream across regional transit corridors</p>
            </div>
            <button
              onClick={() => navigate('/live-tracking')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
            >
              <span>Full Screen Map</span>
              <ArrowUpRight size={14} />
            </button>
          </div>

          <MapView 
            vehicles={vehicles} 
            height="h-[360px]" 
            onSelectVehicle={(v) => navigate(`/live-tracking?vehicle=${v.registration_number}`)}
          />
        </div>

        {/* Delivery Completion & Dispatch Health (1 Col) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Shipment Status Distribution</h2>
            <p className="text-xs text-slate-500">Active shipment volume by delivery progression</p>

            <div className="h-56 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deliveryMetrics} layout="vertical" margin={{ top: 5, right: 10, left: 20, bottom: 5 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="status" tick={{ fontSize: 11, fill: '#64748b' }} width={80} />
                  <Tooltip 
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }} 
                  />
                  <Bar dataKey="count" fill="#2563eb" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Fleet On-Time Rate:</span>
            <span className="font-bold text-emerald-600">{logistics.on_time_delivery_rate || 94.2}%</span>
          </div>
        </div>
      </div>

      {/* Charts Row: Fuel Trends & Route Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fuel Consumption Trend */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Fuel Consumption Trend (Liters)</h2>
              <p className="text-xs text-slate-500">Monthly fleet fuel burn and efficiency trend</p>
            </div>
            <span className="text-xs font-mono font-bold text-blue-600 px-2 py-1 rounded-md bg-blue-50 border border-blue-200">
              Avg 4.8 km/L
            </span>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={fuelTrends} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip 
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }} 
                />
                <Line 
                  type="monotone" 
                  dataKey="consumption_liters" 
                  name="Fuel (Liters)" 
                  stroke="#2563eb" 
                  strokeWidth={3} 
                  dot={{ r: 4, fill: '#2563eb' }} 
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live Shipments Progress Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Active Consignments</h2>
                <p className="text-xs text-slate-500">Live progress and ETA across regional routes</p>
              </div>
              <button 
                onClick={() => navigate('/shipments')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
              >
                View all ({shipments.length})
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="pb-2.5">Tracking ID</th>
                    <th className="pb-2.5">Corridor</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5">Progress</th>
                    <th className="pb-2.5 text-right">ETA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipments.slice(0, 5).map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 font-mono font-bold text-blue-600">{s.tracking_code}</td>
                      <td className="py-2.5 text-slate-700 font-medium">{s.origin} → {s.destination}</td>
                      <td className="py-2.5">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                          s.status === 'In Transit' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                          s.status === 'Delivered' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                          s.status === 'Delayed' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="w-24 bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div 
                            className={`h-full rounded-full ${s.status === 'Delayed' ? 'bg-rose-500' : 'bg-blue-600'}`}
                            style={{ width: `${s.progress}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 text-right text-slate-500 font-mono">{s.eta}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
