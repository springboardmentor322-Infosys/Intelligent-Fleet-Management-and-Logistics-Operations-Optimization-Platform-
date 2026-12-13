import React, { useState, useEffect } from 'react';
import { 
  Wrench, 
  Plus, 
  Search, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  DollarSign, 
  ShieldAlert, 
  Calendar, 
  FileCheck,
  Check
} from 'lucide-react';
import Modal from '../components/Modal';
import api from '../services/api';

const CATEGORIES = ['Oil Change', 'Tire Replacement', 'Engine Service', 'Brake Service', 'General Inspection'];
const STATUSES = ['Scheduled', 'Due Soon', 'Overdue', 'Completed'];

export default function Maintenance() {
  const [records, setRecords] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [healthOverview, setHealthOverview] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [activeRecord, setActiveRecord] = useState(null);

  // Forms
  const [formData, setFormData] = useState({
    vehicle_reg: '',
    category: 'Oil Change',
    description: '',
    scheduled_date: new Date().toISOString().split('T')[0],
    cost: 3500.0,
    status: 'Scheduled',
    technician: 'Fleet Logistics Depot'
  });

  const [completeForm, setCompleteForm] = useState({
    actual_cost: 3500.0,
    technician_notes: 'All diagnostic checks cleared.'
  });

  const loadMaintenanceData = async () => {
    try {
      const [mRes, vRes, hRes] = await Promise.all([
        api.get('/api/maintenance', {
          params: {
            category: categoryFilter || undefined,
            status: statusFilter || undefined
          }
        }),
        api.get('/api/vehicles'),
        api.get('/api/maintenance/health-overview')
      ]);
      setRecords(mRes.data);
      setVehicles(vRes.data);
      setHealthOverview(hRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMaintenanceData();
  }, [categoryFilter, statusFilter]);

  const handleScheduleMaintenance = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/maintenance', formData);
      setScheduleModalOpen(false);
      setFormData({
        vehicle_reg: '',
        category: 'Oil Change',
        description: '',
        scheduled_date: new Date().toISOString().split('T')[0],
        cost: 3500.0,
        status: 'Scheduled',
        technician: 'Fleet Logistics Depot'
      });
      loadMaintenanceData();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to schedule maintenance");
    }
  };

  const handleCompleteService = async (e) => {
    e.preventDefault();
    if (!activeRecord) return;
    try {
      await api.put(`/api/maintenance/${activeRecord.id}/complete?actual_cost=${completeForm.actual_cost}&technician_notes=${encodeURIComponent(completeForm.technician_notes)}`);
      setCompleteModalOpen(false);
      loadMaintenanceData();
    } catch (err) {
      alert("Failed to complete service record");
    }
  };

  const openCompleteModal = (record) => {
    setActiveRecord(record);
    setCompleteForm({
      actual_cost: record.cost || 3500,
      technician_notes: 'Completed in full compliance with ISO standards.'
    });
    setCompleteModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Fleet Maintenance &amp; Health</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Predictive upkeep scheduling, diagnostic alerts, and repair lifecycle management.
          </p>
        </div>

        <button
          onClick={() => setScheduleModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/30 transition-all flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          <span>Schedule Service</span>
        </button>
      </div>

      {/* Fleet Health Overview Cards */}
      {healthOverview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase">Fleet Health Score</div>
            <div className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1">
              {healthOverview.fleet_health_index}%
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Based on overdue diagnostic checks</div>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase">Critical Overdue</div>
            <div className="text-2xl sm:text-3xl font-black text-rose-600 mt-1">
              {healthOverview.overdue_tasks}
            </div>
            <div className="text-[11px] text-rose-500 font-semibold mt-0.5">Immediate depot grounding</div>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase">Due Soon Tasks</div>
            <div className="text-2xl sm:text-3xl font-black text-amber-500 mt-1">
              {healthOverview.due_soon_tasks}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Due within 14 calendar days</div>
          </div>

          <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase">Completed Services</div>
            <div className="text-2xl sm:text-3xl font-black text-blue-600 mt-1">
              {healthOverview.completed_services}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Verified service certificates</div>
          </div>
        </div>
      )}

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:outline-none"
          >
            <option value="">All 5 Service Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:outline-none"
          >
            <option value="">All Statuses</option>
            {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>

          {(categoryFilter || statusFilter) && (
            <button
              onClick={() => { setCategoryFilter(''); setStatusFilter(''); }}
              className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1"
            >
              Reset
            </button>
          )}
        </div>

        <div className="text-xs text-slate-400">
          Showing <b>{records.length}</b> maintenance service orders
        </div>
      </div>

      {/* Maintenance Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px] tracking-wider">
                <th className="py-3 px-4">Vehicle Unit</th>
                <th className="py-3 px-4">Maintenance Category</th>
                <th className="py-3 px-4">Service Description</th>
                <th className="py-3 px-4">Scheduled Date</th>
                <th className="py-3 px-4">Est. Cost</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                    {r.vehicle_reg}
                  </td>

                  <td className="py-3.5 px-4">
                    <span className="font-semibold text-slate-800">{r.category}</span>
                    <div className="text-[11px] text-slate-400 font-sans">{r.technician}</div>
                  </td>

                  <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                    {r.description}
                  </td>

                  <td className="py-3.5 px-4 font-mono text-slate-700">
                    <div>{r.scheduled_date}</div>
                    {r.completed_date && (
                      <div className="text-[10px] text-emerald-600">Done: {r.completed_date}</div>
                    )}
                  </td>

                  <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                    ₹{r.cost?.toLocaleString()}
                  </td>

                  <td className="py-3.5 px-4">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                      r.status === 'Completed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                      r.status === 'Overdue' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                      r.status === 'Due Soon' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                      'bg-slate-100 text-slate-600'
                    }`}>
                      {r.status}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 text-right">
                    {r.status !== 'Completed' ? (
                      <button
                        onClick={() => openCompleteModal(r)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-all flex items-center gap-1 ml-auto"
                      >
                        <Check size={12} />
                        <span>Sign Off</span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-600 flex items-center justify-end gap-1">
                        <CheckCircle2 size={14} /> Certified
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Schedule Maintenance Modal */}
      <Modal
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Schedule Fleet Maintenance Order"
        subtitle="Select maintenance category and schedule workshop bay."
      >
        <form onSubmit={handleScheduleMaintenance} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Vehicle Unit *</label>
            <select
              required
              value={formData.vehicle_reg}
              onChange={(e) => setFormData({ ...formData, vehicle_reg: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
            >
              <option value="">-- Choose fleet vehicle --</option>
              {vehicles.map(v => (
                <option key={v.id} value={v.registration_number}>
                  {v.registration_number} &bull; {v.vehicle_type} ({v.driver_name})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category *</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
              >
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Scheduled Date *</label>
              <input
                type="date"
                required
                value={formData.scheduled_date}
                onChange={(e) => setFormData({ ...formData, scheduled_date: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Estimated Cost (INR)</label>
              <input
                type="number"
                value={formData.cost}
                onChange={(e) => setFormData({ ...formData, cost: parseFloat(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Status Level</label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
              >
                <option value="Scheduled">Scheduled</option>
                <option value="Due Soon">Due Soon</option>
                <option value="Overdue">Overdue (Critical)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Work Description / Symptoms</label>
            <textarea
              rows="2"
              placeholder="e.g. 50,000 km oil filter change and brake pad thickness calibration."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setScheduleModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30"
            >
              Schedule Ticket
            </button>
          </div>
        </form>
      </Modal>

      {/* Complete Maintenance Modal */}
      <Modal
        isOpen={completeModalOpen}
        onClose={() => setCompleteModalOpen(false)}
        title={`Sign Off Service: ${activeRecord?.vehicle_reg}`}
        subtitle={`Category: ${activeRecord?.category}`}
      >
        <form onSubmit={handleCompleteService} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Final Certified Cost (INR)</label>
            <input
              type="number"
              required
              value={completeForm.actual_cost}
              onChange={(e) => setCompleteForm({ ...completeForm, actual_cost: parseFloat(e.target.value) })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Technician Sign-off Notes</label>
            <textarea
              rows="3"
              value={completeForm.technician_notes}
              onChange={(e) => setCompleteForm({ ...completeForm, technician_notes: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCompleteModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-md shadow-emerald-600/30"
            >
              Certify &amp; Release Vehicle
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
