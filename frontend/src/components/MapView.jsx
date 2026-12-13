import React, { useState, useEffect } from 'react';
import { Truck, Navigation, Gauge, Fuel, Thermometer, Radio, MapPin, Maximize2 } from 'lucide-react';

export default function MapView({ vehicles = [], activeVehicle = null, onSelectVehicle, height = 'h-[500px]' }) {
  const [selected, setSelected] = useState(activeVehicle || (vehicles.length > 0 ? vehicles[0] : null));

  useEffect(() => {
    if (activeVehicle) {
      setSelected(activeVehicle);
    } else if (!selected && vehicles.length > 0) {
      setSelected(vehicles[0]);
    }
  }, [activeVehicle, vehicles]);

  // South-Central India coordinate bounding box for vector display
  // Lat: 12.5 to 19.5, Lng: 77.0 to 83.5
  const minLat = 12.5, maxLat = 19.5;
  const minLng = 76.5, maxLng = 83.5;

  const projectToMap = (lat, lng) => {
    const x = ((lng - minLng) / (maxLng - minLng)) * 100;
    const y = ((maxLat - lat) / (maxLat - minLat)) * 100;
    return { x: Math.max(5, Math.min(95, x)), y: Math.max(5, Math.min(95, y)) };
  };

  const cities = [
    { name: 'Hyderabad Hub', lat: 17.3850, lng: 78.4867, isHub: true },
    { name: 'Vijayawada DC', lat: 16.5062, lng: 80.6480, isHub: true },
    { name: 'Guntur Terminal', lat: 16.3067, lng: 80.4365 },
    { name: 'Bengaluru Logistics', lat: 12.9716, lng: 77.5946, isHub: true },
    { name: 'Chennai Port', lat: 13.0827, lng: 80.2707, isHub: true },
    { name: 'Visakhapatnam Harbor', lat: 17.6868, lng: 83.2185 }
  ];

  return (
    <div className={`relative ${height} w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 shadow-inner flex flex-col`}>
      {/* Map Control Bar Overlay */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
        <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 text-white text-xs font-semibold flex items-center gap-2 shadow-lg">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span>Live GPS Telematics Vector Engine</span>
        </div>
      </div>

      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 text-slate-300 text-xs font-mono">
          {vehicles.length} Units Online
        </div>
      </div>

      {/* SVG Vector Map Container */}
      <div className="relative flex-1 w-full h-full bg-gradient-to-br from-slate-950 via-slate-900 to-[#071329] select-none overflow-hidden">
        {/* Subtle Map Grid lines */}
        <svg className="absolute inset-0 w-full h-full opacity-20 pointer-events-none">
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#3b82f6" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>

        {/* Major Logistics Corridors Polylines */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          {/* Hyderabad to Vijayawada Corridor */}
          <line
            x1={`${projectToMap(17.3850, 78.4867).x}%`}
            y1={`${projectToMap(17.3850, 78.4867).y}%`}
            x2={`${projectToMap(16.5062, 80.6480).x}%`}
            y2={`${projectToMap(16.5062, 80.6480).y}%`}
            stroke="#2563eb"
            strokeWidth="3"
            strokeDasharray="6 4"
            className="animate-pulse opacity-70"
          />
          {/* Hyderabad to Bengaluru Corridor */}
          <line
            x1={`${projectToMap(17.3850, 78.4867).x}%`}
            y1={`${projectToMap(17.3850, 78.4867).y}%`}
            x2={`${projectToMap(12.9716, 77.5946).x}%`}
            y2={`${projectToMap(12.9716, 77.5946).y}%`}
            stroke="#3b82f6"
            strokeWidth="2.5"
            strokeDasharray="4 4"
            className="opacity-50"
          />
          {/* Vijayawada to Chennai Corridor */}
          <line
            x1={`${projectToMap(16.5062, 80.6480).x}%`}
            y1={`${projectToMap(16.5062, 80.6480).y}%`}
            x2={`${projectToMap(13.0827, 80.2707).x}%`}
            y2={`${projectToMap(13.0827, 80.2707).y}%`}
            stroke="#06b6d4"
            strokeWidth="2"
            strokeDasharray="5 3"
            className="opacity-50"
          />
          {/* Visakhapatnam to Vijayawada */}
          <line
            x1={`${projectToMap(17.6868, 83.2185).x}%`}
            y1={`${projectToMap(17.6868, 83.2185).y}%`}
            x2={`${projectToMap(16.5062, 80.6480).x}%`}
            y2={`${projectToMap(16.5062, 80.6480).y}%`}
            stroke="#8b5cf6"
            strokeWidth="2"
            strokeDasharray="4 4"
            className="opacity-50"
          />

          {/* Geofence Hub Rings */}
          {cities.map((city, idx) => {
            const pos = projectToMap(city.lat, city.lng);
            return (
              <circle
                key={idx}
                cx={`${pos.x}%`}
                cy={`${pos.y}%`}
                r="18"
                fill="none"
                stroke={city.isHub ? "#3b82f6" : "#64748b"}
                strokeWidth="1"
                strokeDasharray="3 3"
                className="opacity-40"
              />
            );
          })}
        </svg>

        {/* City / Terminal Markers */}
        {cities.map((city, idx) => {
          const pos = projectToMap(city.lat, city.lng);
          return (
            <div
              key={idx}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
            >
              <div className={`w-3 h-3 rounded-full ${city.isHub ? 'bg-blue-400 ring-4 ring-blue-500/20' : 'bg-slate-400'} shadow-md`} />
              <span className="mt-1 text-[10px] font-mono font-medium text-slate-300 px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-800 whitespace-nowrap shadow-sm">
                {city.name}
              </span>
            </div>
          );
        })}

        {/* Real-time Moving Vehicles */}
        {vehicles.map((v) => {
          const lat = v.current_lat || 17.3850;
          const lng = v.current_lng || 78.4867;
          const pos = projectToMap(lat, lng);
          const isSelected = selected && selected.registration_number === v.registration_number;

          return (
            <div
              key={v.id || v.registration_number}
              onClick={() => {
                setSelected(v);
                if (onSelectVehicle) onSelectVehicle(v);
              }}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all duration-700 ease-out z-10 group ${
                isSelected ? 'scale-125 z-30' : 'hover:scale-115'
              }`}
            >
              {/* Ping Ring for moving vehicle */}
              {v.status === 'On Trip' && (
                <div className="absolute -inset-2 rounded-full bg-blue-500/40 animate-ping" />
              )}

              {/* Marker Icon */}
              <div className={`relative p-2 rounded-xl flex items-center justify-center shadow-xl border transition-all ${
                isSelected 
                  ? 'bg-blue-600 text-white border-white ring-4 ring-blue-500/30' 
                  : v.status === 'On Trip'
                    ? 'bg-emerald-500 text-white border-emerald-300'
                    : v.status === 'Maintenance'
                      ? 'bg-amber-500 text-white border-amber-300'
                      : 'bg-slate-800 text-slate-200 border-slate-600'
              }`}>
                <Truck size={16} />
              </div>

              {/* Tooltip Label */}
              <div className={`absolute left-1/2 -translate-x-1/2 -bottom-7 whitespace-nowrap px-2 py-0.5 rounded-md text-[10px] font-mono font-bold tracking-tight shadow-md border pointer-events-none transition-opacity ${
                isSelected
                  ? 'bg-blue-600 text-white border-blue-400 opacity-100'
                  : 'bg-slate-900/90 text-slate-300 border-slate-700 opacity-90 group-hover:opacity-100'
              }`}>
                {v.registration_number} ({v.speed_kmh || 0} km/h)
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Vehicle Live Telematics Floating HUD */}
      {selected && (
        <div className="p-4 bg-slate-900/95 border-t border-slate-800 backdrop-blur-md flex flex-wrap items-center justify-between gap-4 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Truck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-white tracking-wide">{selected.registration_number}</h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                  selected.status === 'On Trip' ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40' :
                  selected.status === 'Available' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' :
                  'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                }`}>
                  {selected.status}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {selected.vehicle_type} &bull; Driver: <span className="text-slate-200 font-semibold">{selected.driver_name || 'Unassigned'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 sm:gap-6 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <Gauge size={16} className="text-blue-400" />
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">SPEED</span>
                <span className="font-bold text-slate-100">{selected.speed_kmh || 0} km/h</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Fuel size={16} className="text-emerald-400" />
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">FUEL / BATTERY</span>
                <span className="font-bold text-slate-100">{selected.fuel_level || 80}%</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <MapPin size={16} className="text-purple-400" />
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">GPS COORDS</span>
                <span className="font-bold text-slate-100">
                  {selected.current_lat ? `${selected.current_lat.toFixed(3)}, ${selected.current_lng.toFixed(3)}` : '17.385, 78.486'}
                </span>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-1.5">
              <Navigation size={16} className="text-cyan-400" />
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">ODOMETER</span>
                <span className="font-bold text-slate-100">{selected.odometer_km || 12450} km</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
