import React, { useState, useEffect } from 'react';
import { 
  Truck, 
  Plus, 
  Search, 
  Filter, 
  UserPlus, 
  Edit2, 
  Trash2, 
  Fuel, 
  Weight, 
  Gauge, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';
import Modal from '../components/Modal';
import api from '../services/api';

const VEHICLE_TYPES = ['Heavy Cargo Truck', 'Medium Express Van', 'Refrigerated Carrier', 'Mini Cargo Truck', 'Light Commercial Van'];
const FUEL_TYPES = ['Diesel', 'Electric', 'CNG', 'Hybrid'];
const STATUSES = ['Available', 'On Trip', 'Maintenance', 'Inactive'];

export default function Vehicles() {
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState(null);

  // Form states
  const [formData, setFormData] = useState({
    registration_number: '',
    vehicle_type: 'Heavy Cargo Truck',
    capacity: 15.0,
    fuel_type: 'Diesel',
    status: 'Available',
    fuel_level: 90.0,
    odometer_km: 15000.0
  });

  const [selectedDriverId, setSelectedDriverId] = useState('');

  const loadData = async () => {
    try {
      const [vRes, dRes] = await Promise.all([
        api.get('/api/vehicles', {
          params: {
            status: statusFilter || undefined,
            type: typeFilter || undefined,
            search: search || undefined
          }
        }),
        api.get('/api/drivers')
      ]);
      setVehicles(vRes.data);
      setDrivers(dRes.data);
    } catch (err) {
      console.error("Failed to load vehicles:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, typeFilter, search]);

  const handleCreateVehicle = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/vehicles', formData);
      setAddModalOpen(false);
      setFormData({
        registration_number: '',
        vehicle_type: 'Heavy Cargo Truck',
        capacity: 15.0,
        fuel_type: 'Diesel',
        status: 'Available',
        fuel_level: 90.0,
        odometer_km: 15000.0
      });
      loadData();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to create vehicle");
    }
  };

  const handleAssignDriver = async (e) => {
    e.preventDefault();
    if (!selectedVehicle || !selectedDriverId) return;
    try {
      await api.post(`/api/vehicles/${selectedVehicle.id}/assign-driver?driver_id=${selectedDriverId}`);
      setAssignModalOpen(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to assign driver");
    }
  };

  const handleDeleteVehicle = async (id) => {
    if (!window.confirm("Are you sure you want to remove this vehicle from the fleet?")) return;
    try {
      await api.delete(`/api/vehicles/${id}`);
      loadData();
    } catch (err) {
      alert("Failed to delete vehicle");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Fleet Vehicle Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Register, configure, inspect, and assign commercial vehicles across operational zones.
          </p>
        </div>

        <button
          onClick={() => setAddModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/30 transition-all flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          <span>Register Vehicle</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search registration or driver..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-slate-50 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:outline-none"
          >
            <option value="">All Statuses</option>
            {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:outline-none"
          >
            <option value="">All Vehicle Types</option>
            {VEHICLE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>

          {(statusFilter || typeFilter || search) && (
            <button
              onClick={() => { setStatusFilter(''); setTypeFilter(''); setSearch(''); }}
              className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Vehicles Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px] tracking-wider">
                <th className="py-3 px-4">Registration</th>
                <th className="py-3 px-4">Type &amp; Capacity</th>
                <th className="py-3 px-4">Fuel &amp; Odometer</th>
                <th className="py-3 px-4">Assigned Driver</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vehicles.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400">
                    <Truck size={36} className="mx-auto mb-2 text-slate-300 stroke-[1.5]" />
                    <p className="font-semibold text-slate-600">No vehicles found</p>
                    <p className="text-xs text-slate-400 mt-0.5">Try adjusting search filters or register a new vehicle.</p>
                  </td>
                </tr>
              ) : (
                vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-slate-900 text-sm">{v.registration_number}</div>
                      <div className="text-[11px] text-slate-400 font-mono">ID: #{v.id}</div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800">{v.vehicle_type}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Weight size={13} className="text-slate-400" />
                        <span>Payload: <b>{v.capacity}</b> Tons</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-16 bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div 
                            className={`h-full rounded-full ${v.fuel_level < 25 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                            style={{ width: `${v.fuel_level}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-700">{v.fuel_level}%</span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-1">
                        {v.fuel_type} &bull; {v.odometer_km?.toLocaleString()} km
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800">{v.driver_name || 'Unassigned'}</div>
                      <button
                        onClick={() => { setSelectedVehicle(v); setAssignModalOpen(true); }}
                        className="text-[11px] text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1 mt-0.5"
                      >
                        <UserPlus size={12} />
                        {v.driver_name ? 'Change Driver' : 'Assign Driver'}
                      </button>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                        v.status === 'Available' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                        v.status === 'On Trip' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                        v.status === 'Maintenance' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {v.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleDeleteVehicle(v.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete Vehicle"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register Vehicle Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Register New Fleet Vehicle"
        subtitle="Add a commercial vehicle to the centralized fleet registry."
      >
        <form onSubmit={handleCreateVehicle} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Registration Plate Number *</label>
            <input
              type="text"
              required
              placeholder="e.g. AP39FF1024 or TS09JK3312"
              value={formData.registration_number}
              onChange={(e) => setFormData({ ...formData, registration_number: e.target.value.toUpperCase() })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Vehicle Type</label>
              <select
                value={formData.vehicle_type}
                onChange={(e) => setFormData({ ...formData, vehicle_type: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
              >
                {VEHICLE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fuel Type</label>
              <select
                value={formData.fuel_type}
                onChange={(e) => setFormData({ ...formData, fuel_type: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
              >
                {FUEL_TYPES.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payload Capacity (Metric Tons)</label>
              <input
                type="number"
                step="0.5"
                required
                value={formData.capacity}
                onChange={(e) => setFormData({ ...formData, capacity: parseFloat(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Initial Fuel Level (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={formData.fuel_level}
                onChange={(e) => setFormData({ ...formData, fuel_level: parseFloat(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30"
            >
              Save Vehicle
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Driver Modal */}
      <Modal
        isOpen={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={`Assign Driver to ${selectedVehicle?.registration_number}`}
        subtitle="Select a verified commercial transport driver."
      >
        <form onSubmit={handleAssignDriver} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Select Driver</label>
            <select
              required
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
            >
              <option value="">-- Choose verified driver --</option>
              {drivers.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.license_number}) &bull; Rating: {d.safety_rating}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30"
            >
              Confirm Assignment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
