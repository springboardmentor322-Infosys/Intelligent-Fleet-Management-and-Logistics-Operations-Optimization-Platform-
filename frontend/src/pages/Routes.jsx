import React, { useState, useEffect } from 'react';
import { 
  Route as RouteIcon, 
  Zap, 
  Fuel, 
  ShieldAlert, 
  Compass, 
  ArrowRight, 
  RefreshCw, 
  Clock, 
  MapPin, 
  CheckCircle2,
  TrendingDown
} from 'lucide-react';
import api from '../services/api';

const ROUTE_STRATEGIES = [
  { id: 'Fastest', name: 'Fastest Route', icon: Zap, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200', desc: 'Maximizes expressway transit speed' },
  { id: 'Shortest', name: 'Shortest Route', icon: Compass, color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-200', desc: 'Minimizes total geographical distance' },
  { id: 'Fuel Efficient', name: 'Fuel Efficient', icon: Fuel, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', desc: 'Optimized throttle and lowest consumption' },
  { id: 'Traffic Avoidance', name: 'Traffic Avoidance', icon: ShieldAlert, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', desc: 'Smart bypass navigating around gridlocks' }
];

const CITIES = ['Hyderabad', 'Vijayawada', 'Guntur', 'Chennai', 'Bengaluru', 'Visakhapatnam', 'Mumbai'];

export default function Routes() {
  const [routes, setRoutes] = useState([]);
  const [origin, setOrigin] = useState('Vijayawada');
  const [destination, setDestination] = useState('Hyderabad');
  const [selectedStrategy, setSelectedStrategy] = useState('Fastest');
  const [calculatedPlan, setCalculatedPlan] = useState(null);
  const [calculating, setCalculating] = useState(false);
  const [recalculatingId, setRecalculatingId] = useState(null);

  const loadSavedRoutes = async () => {
    try {
      const res = await api.get('/api/routes');
      setRoutes(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadSavedRoutes();
  }, []);

  const handleCalculateRoute = async (save = false) => {
    if (origin === destination) {
      alert("Origin and Destination must be different cities");
      return;
    }
    setCalculating(true);
    try {
      const res = await api.post(`/api/routes/optimize?origin=${origin}&destination=${destination}&strategy=${encodeURIComponent(selectedStrategy)}&save=${save}`);
      setCalculatedPlan(res.data);
      if (save) loadSavedRoutes();
    } catch (err) {
      alert("Failed to compute route optimization");
    } finally {
      setCalculating(false);
    }
  };

  const handleRecalculate = async (id) => {
    setRecalculatingId(id);
    try {
      await api.post(`/api/routes/${id}/recalculate`);
      loadSavedRoutes();
    } catch (err) {
      alert("Failed to recalculate route");
    } finally {
      setRecalculatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Route Optimization Engine</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          AI-driven corridor optimization: Shortest, Fastest, Traffic-Bypass, and Fuel-Efficient topologies.
        </p>
      </div>

      {/* Route Generator Workbench */}
      <div className="p-6 bg-white rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <RouteIcon size={18} className="text-blue-600" />
          <span>Interactive Route Optimizer &amp; Traffic Engine</span>
        </h2>

        {/* Input selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Origin Terminal</label>
            <select
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
            >
              {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Destination Hub</label>
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
            >
              {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-1 flex items-end gap-2">
            <button
              onClick={() => handleCalculateRoute(false)}
              disabled={calculating}
              className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-600/30 transition-all disabled:opacity-50"
            >
              {calculating ? 'Optimizing Corridor...' : 'Calculate Routes'}
            </button>
            <button
              onClick={() => handleCalculateRoute(true)}
              disabled={calculating}
              className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm shadow-sm transition-all"
            >
              Save Plan
            </button>
          </div>
        </div>

        {/* Strategy Selector Pills */}
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
            Optimization Strategy Profile
          </label>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {ROUTE_STRATEGIES.map((strat) => {
              const Icon = strat.icon;
              const isSelected = selectedStrategy === strat.id;
              return (
                <div
                  key={strat.id}
                  onClick={() => setSelectedStrategy(strat.id)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? `${strat.bg} ${strat.border} shadow-sm ring-2 ring-blue-500/30`
                      : 'bg-slate-50/50 hover:bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon size={16} className={strat.color} />
                    <span className="text-xs font-bold text-slate-800">{strat.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">{strat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Real-time Calculation Result HUD */}
        {calculatedPlan && (
          <div className="mt-4 p-5 rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-xl animate-in fade-in duration-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/40 uppercase">
                    {calculatedPlan.strategy} Mode
                  </span>
                  <h3 className="text-base font-bold text-white">
                    {calculatedPlan.origin} → {calculatedPlan.destination}
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-1">{calculatedPlan.description}</p>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">TOTAL DISTANCE</div>
                  <div className="text-base font-bold text-white">{calculatedPlan.distance_km} km</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">ESTIMATED TRAVEL</div>
                  <div className="text-base font-bold text-emerald-400">{calculatedPlan.eta}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <div className="text-[10px] text-slate-400">Fuel Required</div>
                <div className="text-sm font-bold text-white mt-0.5">{calculatedPlan.fuel_estimate_liters} Liters</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <div className="text-[10px] text-slate-400">Est. Operating Cost</div>
                <div className="text-sm font-bold text-emerald-400 mt-0.5">₹{calculatedPlan.cost_estimate?.toLocaleString()}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <div className="text-[10px] text-slate-400">Waypoints Computed</div>
                <div className="text-sm font-bold text-blue-400 mt-0.5">{calculatedPlan.waypoints?.length} Checkpoints</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                <div className="text-[10px] text-slate-400">Traffic Congestion Index</div>
                <div className="text-sm font-bold text-white mt-0.5">Low-Moderate (Clear)</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Saved Active Fleet Routes Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Active Enterprise Route Registry</h3>
            <p className="text-xs text-slate-500">Continuous telemetry monitoring and automatic detour recalculation</p>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500">
            {routes.length} Active Corridors
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px] tracking-wider">
                <th className="py-3 px-4">Route Code</th>
                <th className="py-3 px-4">Corridor Name</th>
                <th className="py-3 px-4">Strategy Profile</th>
                <th className="py-3 px-4">Distance &amp; ETA</th>
                <th className="py-3 px-4">Traffic Level</th>
                <th className="py-3 px-4 text-right">Dynamic Reroute</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {routes.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold text-blue-600">{r.route_code}</td>
                  <td className="py-3.5 px-4 font-semibold text-slate-800">{r.name}</td>
                  <td className="py-3.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      r.optimization_type === 'Fastest' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                      r.optimization_type === 'Fuel Efficient' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                      r.optimization_type === 'Traffic Avoidance' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                      'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    }`}>
                      {r.optimization_type}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-700">
                    <div>{r.distance_km} km</div>
                    <div className="text-[11px] text-slate-400">{r.eta}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      r.traffic_level === 'Heavy' ? 'bg-rose-100 text-rose-700' :
                      r.traffic_level === 'Moderate' ? 'bg-amber-100 text-amber-700' :
                      'bg-emerald-100 text-emerald-700'
                    }`}>
                      {r.traffic_level}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      onClick={() => handleRecalculate(r.id)}
                      disabled={recalculatingId === r.id}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-all flex items-center gap-1.5 ml-auto"
                    >
                      <RefreshCw size={12} className={recalculatingId === r.id ? 'animate-spin text-blue-600' : ''} />
                      <span>{recalculatingId === r.id ? 'Rerouting...' : 'Recalculate'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
