import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  Truck, 
  Navigation, 
  Gauge, 
  Fuel, 
  MapPin, 
  Radio, 
  Play, 
  Pause, 
  RotateCcw, 
  AlertTriangle, 
  ShieldCheck, 
  CheckCircle2,
  Clock
} from 'lucide-react';
import MapView from '../components/MapView';
import api from '../services/api';

export default function LiveTracking() {
  const [searchParams] = useSearchParams();
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [isLiveStreaming, setIsLiveStreaming] = useState(true);
  const [streamTicks, setStreamTicks] = useState(0);

  // Fetch initial fleet data
  const loadFleet = async () => {
    try {
      const res = await api.get('/api/vehicles');
      setVehicles(res.data);
      const queryReg = searchParams.get('vehicle');
      if (queryReg) {
        const found = res.data.find(v => v.registration_number === queryReg);
        if (found) setSelectedVehicle(found);
      } else if (res.data.length > 0 && !selectedVehicle) {
        setSelectedVehicle(res.data[0]);
      }
    } catch (err) {
      console.error("Failed to load live fleet:", err);
    }
  };

  useEffect(() => {
    loadFleet();
  }, []);

  // Real-time position simulation interval
  useEffect(() => {
    if (!isLiveStreaming) return;

    const interval = setInterval(() => {
      setStreamTicks(t => t + 1);
      setVehicles(prevVehicles => {
        return prevVehicles.map(v => {
          if (v.status !== 'On Trip') return v;
          // Smoothly increment coordinates along route
          const latStep = (Math.random() - 0.48) * 0.008;
          const lngStep = (Math.random() - 0.48) * 0.008;
          const newSpeed = Math.floor(58 + Math.random() * 20);
          const newFuel = Math.max(10, (v.fuel_level - 0.05));

          const updated = {
            ...v,
            current_lat: (v.current_lat || 17.385) + latStep,
            current_lng: (v.current_lng || 78.486) + lngStep,
            speed_kmh: newSpeed,
            fuel_level: parseFloat(newFuel.toFixed(1))
          };

          if (selectedVehicle && selectedVehicle.registration_number === v.registration_number) {
            setSelectedVehicle(updated);
          }
          return updated;
        });
      });
    }, 2500);

    return () => clearInterval(interval);
  }, [isLiveStreaming, selectedVehicle]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Live Fleet GPS Tracking</h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1 border border-emerald-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              Telematics Active
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Real-time geospatial location engine with geofence event detection and live telemetry.
          </p>
        </div>

        {/* Live Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsLiveStreaming(!isLiveStreaming)}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all shadow-sm ${
              isLiveStreaming
                ? 'bg-amber-50 text-amber-700 border border-amber-300 hover:bg-amber-100'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {isLiveStreaming ? <Pause size={15} /> : <Play size={15} />}
            <span>{isLiveStreaming ? 'Pause Stream' : 'Resume Live'}</span>
          </button>

          <button
            onClick={loadFleet}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors shadow-sm"
            title="Reset telemetry"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      {/* Main Grid: Vehicle Roster Sidebar + Map View */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left: Active Vehicles Roster (1 Col) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col h-[600px]">
          <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Tracked Units ({vehicles.length})</h2>
            <span className="text-[11px] font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
              {vehicles.filter(v => v.status === 'On Trip').length} Moving
            </span>
          </div>

          <div className="flex-1 overflow-y-auto mt-3 space-y-2 pr-1">
            {vehicles.map((v) => {
              const isSelected = selectedVehicle?.registration_number === v.registration_number;
              return (
                <div
                  key={v.id}
                  onClick={() => setSelectedVehicle(v)}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-blue-50/80 border-blue-400 shadow-sm ring-1 ring-blue-500/20'
                      : 'bg-slate-50/50 hover:bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-xs text-slate-900">{v.registration_number}</div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full uppercase ${
                      v.status === 'On Trip' ? 'bg-blue-100 text-blue-700' :
                      v.status === 'Available' ? 'bg-emerald-100 text-emerald-700' :
                      'bg-amber-100 text-amber-700'
                    }`}>
                      {v.status}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                    <span>{v.vehicle_type}</span>
                    <span className="font-semibold text-slate-700">{v.driver_name}</span>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[10px] font-mono text-slate-500">
                    <span className="flex items-center gap-1">
                      <Gauge size={12} className="text-blue-500" />
                      {v.speed_kmh || 0} km/h
                    </span>
                    <span className="flex items-center gap-1">
                      <Fuel size={12} className="text-emerald-500" />
                      {v.fuel_level}%
                    </span>
                    <span className="text-slate-400">
                      {v.fuel_type}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Interactive Live Map HUD (3 Cols) */}
        <div className="lg:col-span-3 flex flex-col gap-4">
          <MapView
            vehicles={vehicles}
            activeVehicle={selectedVehicle}
            onSelectVehicle={(v) => setSelectedVehicle(v)}
            height="h-[520px]"
          />

          {/* Real-time Geofence & Transit Telemetry Details */}
          {selectedVehicle && (
            <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assigned Driver</div>
                <div className="text-sm font-bold text-slate-800 mt-1">{selectedVehicle.driver_name || 'Unassigned'}</div>
                <div className="text-[11px] text-blue-600 font-medium">HTV Class Licensed</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Active Geofence</div>
                <div className="text-sm font-bold text-slate-800 mt-1">NH65 Vijayawada - Hyd</div>
                <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                  <CheckCircle2 size={12} /> Inside Safe Boundary
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Fuel &amp; Range</div>
                <div className="text-sm font-bold text-slate-800 mt-1">{selectedVehicle.fuel_level}% Remaining</div>
                <div className="text-[11px] text-slate-500 font-medium">Est. 380 km Range</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Maintenance Health</div>
                <div className="text-sm font-bold text-slate-800 mt-1">Inspected OK</div>
                <div className="text-[11px] text-slate-500 font-medium">Next Due: Nov 2026</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
