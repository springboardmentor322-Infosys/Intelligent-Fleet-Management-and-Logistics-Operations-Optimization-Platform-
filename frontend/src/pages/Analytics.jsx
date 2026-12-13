import React, { useState, useEffect } from 'react';
import { 
  BarChart3, 
  Fuel, 
  Truck, 
  Package, 
  Award, 
  TrendingUp, 
  Activity, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend, 
  CartesianGrid 
} from 'recharts';
import api from '../services/api';

export default function Analytics() {
  const [activeTab, setActiveTab] = useState('fleet');
  const [kpis, setKpis] = useState(null);
  const [fuelTrends, setFuelTrends] = useState([]);
  const [driverRankings, setDriverRankings] = useState([]);
  const [routeEfficiency, setRouteEfficiency] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAnalytics() {
      try {
        const [kpiRes, fuelRes, driverRes, routeRes] = await Promise.all([
          api.get('/api/analytics/dashboard-kpis'),
          api.get('/api/analytics/fuel-trends'),
          api.get('/api/analytics/driver-rankings'),
          api.get('/api/analytics/route-efficiency')
        ]);
        setKpis(kpiRes.data);
        setFuelTrends(fuelRes.data);
        setDriverRankings(driverRes.data);
        setRouteEfficiency(routeRes.data);
      } catch (err) {
        console.error("Analytics fetch error:", err);
      } finally {
        setLoading(false);
      }
    }
    loadAnalytics();
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Fleet Intelligence &amp; Analytics</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Executive operational metrics, fuel economy auditing, and driver performance telemetry.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        {[
          { id: 'fleet', name: 'Fleet & Fuel Intelligence', icon: Fuel },
          { id: 'logistics', name: 'Logistics & Routes', icon: Package },
          { id: 'drivers', name: 'Driver Leaderboard', icon: Award }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-bold border-b-2 transition-all ${
                isActive
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={16} />
              <span>{tab.name}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Fleet & Fuel */}
      {activeTab === 'fleet' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Monthly Fuel Consumption */}
            <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Monthly Fuel Burn (Liters)</h3>
                  <p className="text-xs text-slate-500">Fleet-wide fuel consumption trend</p>
                </div>
                <span className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  -16% vs Last Quarter
                </span>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={fuelTrends}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0' }} />
                    <Bar dataKey="consumption_liters" fill="#2563eb" radius={[6, 6, 0, 0]} name="Consumption (L)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Operating Fuel Expenditure */}
            <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Fuel Expenditure (INR)</h3>
                  <p className="text-xs text-slate-500">Total monthly operating fuel budget</p>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  ₹3.59 Lakh (Oct)
                </span>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={fuelTrends}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0' }} />
                    <Line type="monotone" dataKey="cost_inr" stroke="#10b981" strokeWidth={3} dot={{ r: 4 }} name="Cost (INR)" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Logistics & Routes */}
      {activeTab === 'logistics' && (
        <div className="space-y-6">
          <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <h3 className="text-base font-bold text-slate-900 mb-1">Logistics Corridor Efficiency Ratings</h3>
            <p className="text-xs text-slate-500 mb-4">Calculated efficiency based on travel time, fuel burn, and idle avoidance</p>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={routeEfficiency}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="route" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[60, 100]} tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0' }} />
                  <Bar dataKey="efficiency_score" fill="#3b82f6" radius={[6, 6, 0, 0]} name="Efficiency Index (%)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Driver Leaderboard */}
      {activeTab === 'drivers' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Transport Driver Performance Leaderboard</h3>
              <p className="text-xs text-slate-500">Ranked by safety indices, on-time arrivals, and vehicle fuel efficiency</p>
            </div>
            <span className="text-xs font-mono font-bold text-slate-400">Top Performers</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-4">Rank &amp; Driver</th>
                  <th className="py-3 px-4">Performance Score</th>
                  <th className="py-3 px-4">Attendance Rate</th>
                  <th className="py-3 px-4">Safety Index</th>
                  <th className="py-3 px-4">Assigned Unit</th>
                  <th className="py-3 px-4 text-right">Trips Logged</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {driverRankings.map((d, idx) => (
                  <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 flex items-center gap-3">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-xs ${
                        idx === 0 ? 'bg-amber-100 text-amber-800' :
                        idx === 1 ? 'bg-slate-200 text-slate-800' :
                        idx === 2 ? 'bg-amber-50 text-amber-900 border border-amber-300' :
                        'bg-slate-50 text-slate-600'
                      }`}>
                        #{idx + 1}
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">{d.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{d.license}</div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-blue-600 text-sm">
                      {d.performance}%
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-600 text-sm">
                      {d.attendance}%
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-amber-600 text-sm">
                      {d.safety_rating} / 5.0
                    </td>

                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-700">
                      {d.vehicle}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-800">
                      {d.trips}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
