import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Plus, 
  Search, 
  ShieldCheck, 
  Award, 
  CalendarCheck, 
  Truck, 
  Phone, 
  FileText, 
  Activity, 
  Trash2,
  CheckCircle2
} from 'lucide-react';
import Modal from '../components/Modal';
import api from '../services/api';

export default function Drivers() {
  const [drivers, setDrivers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [activeDriverLogs, setActiveDriverLogs] = useState(null);

  // Form
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    license_number: '',
    license_type: 'Heavy Transport Vehicle (HTV)',
    experience_years: 5,
    status: 'Active',
    attendance_rate: 98.0,
    performance_score: 95.0,
    safety_rating: 4.8
  });

  const loadDrivers = async () => {
    try {
      const res = await api.get('/api/drivers', {
        params: {
          status: statusFilter || undefined,
          search: search || undefined
        }
      });
      setDrivers(res.data);
    } catch (err) {
      console.error("Failed to load drivers:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDrivers();
  }, [search, statusFilter]);

  const handleRegisterDriver = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/drivers', formData);
      setAddModalOpen(false);
      setFormData({
        name: '',
        email: '',
        phone: '',
        license_number: '',
        license_type: 'Heavy Transport Vehicle (HTV)',
        experience_years: 5,
        status: 'Active',
        attendance_rate: 98.0,
        performance_score: 95.0,
        safety_rating: 4.8
      });
      loadDrivers();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to register driver");
    }
  };

  const openDriverLogs = async (driver) => {
    try {
      const res = await api.get(`/api/drivers/${driver.id}/activity-logs`);
      setActiveDriverLogs(res.data);
      setLogModalOpen(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteDriver = async (id) => {
    if (!window.confirm("Are you sure you want to remove this driver?")) return;
    try {
      await api.delete(`/api/drivers/${id}`);
      loadDrivers();
    } catch (err) {
      alert("Failed to delete driver");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Driver Personnel Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Monitor driver credentials, safety performance indices, attendance records, and trip logs.
          </p>
        </div>

        <button
          onClick={() => setAddModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/30 transition-all flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          <span>Register Driver</span>
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search driver by name, license..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-slate-50 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On Trip">On Trip</option>
            <option value="Off Duty">Off Duty</option>
          </select>
        </div>
      </div>

      {/* Drivers Grid / Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {drivers.map((d) => (
          <div key={d.id} className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-black text-sm flex items-center justify-center shadow-md shadow-blue-500/20">
                    {d.name.split(' ').map(n => n[0]).join('')}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{d.name}</h3>
                    <div className="text-[11px] text-slate-400 font-mono">ID: #{d.id} &bull; {d.license_number}</div>
                  </div>
                </div>

                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  d.status === 'On Trip' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                  d.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                  'bg-slate-100 text-slate-600'
                }`}>
                  {d.status}
                </span>
              </div>

              {/* Stats badges */}
              <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-slate-100 text-center">
                <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-bold uppercase">Performance</div>
                  <div className="text-xs font-black text-blue-600 mt-0.5">{d.performance_score}%</div>
                </div>

                <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-bold uppercase">Attendance</div>
                  <div className="text-xs font-black text-emerald-600 mt-0.5">{d.attendance_rate}%</div>
                </div>

                <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-bold uppercase">Safety</div>
                  <div className="text-xs font-black text-amber-600 mt-0.5">{d.safety_rating} / 5.0</div>
                </div>
              </div>

              <div className="mt-3.5 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Assigned Vehicle:</span>
                  <span className="font-mono font-bold text-slate-800">{d.assigned_vehicle}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Total Trips:</span>
                  <span className="font-semibold text-slate-800">{d.total_trips} trips ({d.total_distance_km?.toLocaleString()} km)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Phone:</span>
                  <span className="font-mono text-slate-800">{d.phone}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => openDriverLogs(d)}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1"
              >
                <Activity size={13} />
                <span>View Activity &amp; Trips</span>
              </button>

              <button
                onClick={() => handleDeleteDriver(d.id)}
                className="text-slate-400 hover:text-rose-600 p-1 transition-colors"
                title="Remove driver"
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Register Driver Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Register New Transport Driver"
        subtitle="Verify license credentials and onboard a commercial operator."
      >
        <form onSubmit={handleRegisterDriver} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Legal Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Ramesh Chandra"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Commercial License Number *</label>
              <input
                type="text"
                required
                placeholder="DL-AP-2022-XXXXX"
                value={formData.license_number}
                onChange={(e) => setFormData({ ...formData, license_number: e.target.value.toUpperCase() })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mobile Phone *</label>
              <input
                type="tel"
                required
                placeholder="+91 98490 XXXXX"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">License Type</label>
              <select
                value={formData.license_type}
                onChange={(e) => setFormData({ ...formData, license_type: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
              >
                <option value="Heavy Transport Vehicle (HTV)">Heavy Transport Vehicle (HTV)</option>
                <option value="Commercial Goods Vehicle">Commercial Goods Vehicle</option>
                <option value="Medium Transport Carrier">Medium Transport Carrier</option>
                <option value="Heavy Multi-Axle Vehicle">Heavy Multi-Axle Vehicle</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Driving Experience (Years)</label>
              <input
                type="number"
                min="1"
                max="35"
                value={formData.experience_years}
                onChange={(e) => setFormData({ ...formData, experience_years: parseInt(e.target.value) })}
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
              Onboard Driver
            </button>
          </div>
        </form>
      </Modal>

      {/* Driver Activity Logs Modal */}
      <Modal
        isOpen={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title={`Driver Operational Dossier: ${activeDriverLogs?.driver}`}
        subtitle={`License: ${activeDriverLogs?.license} • Completed Trips: ${activeDriverLogs?.completed_trips}`}
      >
        <div className="space-y-4 text-xs sm:text-sm">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-[10px] text-blue-600 font-bold uppercase">Performance Score</div>
              <div className="text-base font-black text-blue-900 mt-0.5">{activeDriverLogs?.performance_score}%</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] text-emerald-600 font-bold uppercase">Attendance Record</div>
              <div className="text-base font-black text-emerald-900 mt-0.5">{activeDriverLogs?.attendance}%</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] text-amber-600 font-bold uppercase">Safety Index</div>
              <div className="text-base font-black text-amber-900 mt-0.5">{activeDriverLogs?.safety_rating} / 5.0</div>
            </div>
          </div>

          <div className="pt-2">
            <h4 className="font-bold text-slate-800 mb-2">Recent Dispatch Assignments</h4>
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {activeDriverLogs?.recent_shipments?.length === 0 ? (
                <div className="p-4 text-center text-slate-400">No recent dispatch history</div>
              ) : (
                activeDriverLogs?.recent_shipments?.map((s, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between hover:bg-slate-50">
                    <div>
                      <div className="font-mono font-bold text-blue-600">{s.tracking}</div>
                      <div className="text-slate-600 font-medium">{s.route}</div>
                    </div>
                    <div className="text-right">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        {s.status}
                      </span>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">{s.eta}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
