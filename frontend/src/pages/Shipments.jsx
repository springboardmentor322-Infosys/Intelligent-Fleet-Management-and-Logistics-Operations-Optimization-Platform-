import React, { useState, useEffect } from 'react';
import { 
  Package, 
  Plus, 
  Search, 
  Clock, 
  MapPin, 
  Truck, 
  User, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowRight, 
  RefreshCw,
  FileText
} from 'lucide-react';
import Modal from '../components/Modal';
import api from '../services/api';

const SHIPMENT_STATUSES = ['Created', 'Assigned', 'In Transit', 'Delayed', 'Delivered', 'Cancelled'];
const PRIORITIES = ['Low', 'Standard', 'Urgent', 'Express'];

export default function Shipments() {
  const [shipments, setShipments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [trackingModalOpen, setTrackingModalOpen] = useState(false);
  const [activeShipment, setActiveShipment] = useState(null);

  // Forms
  const [createForm, setCreateForm] = useState({
    tracking_code: `FF-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    customer_name: '',
    cargo_type: 'General Freight',
    cargo_weight: 5.0,
    priority: 'Standard',
    origin: 'Vijayawada',
    destination: 'Hyderabad',
    driver_name: 'Unassigned',
    vehicle_reg: 'Unassigned',
    eta: 'Tomorrow, 5:00 PM',
    distance_km: 275.0,
    estimated_time_hours: 5.2
  });

  const [statusForm, setStatusForm] = useState({
    status: 'In Transit',
    progress: 50,
    location: '',
    notes: ''
  });

  const loadShipments = async () => {
    try {
      const [sRes, vRes, dRes] = await Promise.all([
        api.get('/api/shipments', {
          params: {
            status: statusFilter || undefined,
            priority: priorityFilter || undefined,
            search: search || undefined
          }
        }),
        api.get('/api/vehicles'),
        api.get('/api/drivers')
      ]);
      setShipments(sRes.data);
      setVehicles(vRes.data);
      setDrivers(dRes.data);
    } catch (err) {
      console.error("Failed to load shipments:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShipments();
  }, [statusFilter, priorityFilter, search]);

  const handleCreateShipment = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/shipments', createForm);
      setCreateModalOpen(false);
      setCreateForm({
        tracking_code: `FF-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        customer_name: '',
        cargo_type: 'General Freight',
        cargo_weight: 5.0,
        priority: 'Standard',
        origin: 'Vijayawada',
        destination: 'Hyderabad',
        driver_name: 'Unassigned',
        vehicle_reg: 'Unassigned',
        eta: 'Tomorrow, 5:00 PM',
        distance_km: 275.0,
        estimated_time_hours: 5.2
      });
      loadShipments();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to create shipment");
    }
  };

  const handleUpdateStatus = async (e) => {
    e.preventDefault();
    if (!activeShipment) return;
    try {
      await api.put(`/api/shipments/${activeShipment.id}/status`, statusForm);
      setStatusModalOpen(false);
      loadShipments();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to update shipment status");
    }
  };

  const openStatusModal = (shipment) => {
    setActiveShipment(shipment);
    setStatusForm({
      status: shipment.status,
      progress: shipment.progress,
      location: shipment.origin,
      notes: ''
    });
    setStatusModalOpen(true);
  };

  const openTrackingModal = (shipment) => {
    setActiveShipment(shipment);
    setTrackingModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Shipment &amp; Logistics Tracking</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            End-to-end consignment dispatch, real-time milestone audits, and dynamic ETA tracking.
          </p>
        </div>

        <button
          onClick={() => setCreateModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/30 transition-all flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          <span>Book New Shipment</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search tracking code, consignee, route..."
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
            {SHIPMENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:outline-none"
          >
            <option value="">All Priorities</option>
            {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
          </select>

          {(statusFilter || priorityFilter || search) && (
            <button
              onClick={() => { setStatusFilter(''); setPriorityFilter(''); setSearch(''); }}
              className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Shipments Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px] tracking-wider">
                <th className="py-3 px-4">Tracking &amp; Customer</th>
                <th className="py-3 px-4">Origin &rarr; Destination</th>
                <th className="py-3 px-4">Assigned Unit &amp; Driver</th>
                <th className="py-3 px-4">Progress &amp; Status</th>
                <th className="py-3 px-4">ETA Timeline</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shipments.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400">
                    <Package size={36} className="mx-auto mb-2 text-slate-300 stroke-[1.5]" />
                    <p className="font-semibold text-slate-600">No shipments found</p>
                    <p className="text-xs text-slate-400 mt-0.5">Adjust filter criteria or book a new shipment manifest.</p>
                  </td>
                </tr>
              ) : (
                shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-blue-600">{s.tracking_code}</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{s.customer_name}</div>
                      <div className="text-[11px] text-slate-400">{s.cargo_type} &bull; {s.cargo_weight} Tons</div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <span>{s.origin}</span>
                        <ArrowRight size={13} className="text-slate-400" />
                        <span>{s.destination}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {s.distance_km} km ({s.estimated_time_hours} hrs)
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Truck size={13} className="text-blue-500" />
                        <span className="font-mono">{s.vehicle_reg || 'Unassigned'}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <User size={13} className="text-slate-400" />
                        <span>{s.driver_name || 'Unassigned'}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-between mb-1">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          s.status === 'In Transit' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                          s.status === 'Delivered' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                          s.status === 'Delayed' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                          s.status === 'Assigned' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' :
                          'bg-slate-100 text-slate-600'
                        }`}>
                          {s.status}
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-700">{s.progress}%</span>
                      </div>
                      <div className="w-28 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div 
                          className={`h-full rounded-full ${
                            s.status === 'Delivered' ? 'bg-emerald-500' :
                            s.status === 'Delayed' ? 'bg-rose-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${s.progress}%` }}
                        />
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="text-xs font-mono font-semibold text-slate-700 flex items-center gap-1">
                        <Clock size={13} className="text-slate-400" />
                        <span>{s.eta}</span>
                      </div>
                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.2 rounded mt-1 inline-block ${
                        s.priority === 'Express' ? 'bg-purple-100 text-purple-700' :
                        s.priority === 'Urgent' ? 'bg-rose-100 text-rose-700' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {s.priority} Priority
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openStatusModal(s)}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center gap-1"
                        >
                          <RefreshCw size={12} />
                          <span>Status</span>
                        </button>
                        <button
                          onClick={() => openTrackingModal(s)}
                          className="px-2.5 py-1 text-xs font-bold rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors flex items-center gap-1"
                        >
                          <FileText size={12} />
                          <span>Timeline</span>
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

      {/* Book New Shipment Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Book Commercial Consignment Manifest"
        subtitle="Initialize shipment order with customer freight parameters."
      >
        <form onSubmit={handleCreateShipment} className="space-y-4 text-xs sm:text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tracking Code</label>
              <input
                type="text"
                readOnly
                value={createForm.tracking_code}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono text-blue-600 font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Client / Consignee *</label>
              <input
                type="text"
                required
                placeholder="Enterprise Freight Ltd"
                value={createForm.customer_name}
                onChange={(e) => setCreateForm({ ...createForm, customer_name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Origin City *</label>
              <input
                type="text"
                required
                value={createForm.origin}
                onChange={(e) => setCreateForm({ ...createForm, origin: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Destination City *</label>
              <input
                type="text"
                required
                value={createForm.destination}
                onChange={(e) => setCreateForm({ ...createForm, destination: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Cargo Type</label>
              <input
                type="text"
                value={createForm.cargo_type}
                onChange={(e) => setCreateForm({ ...createForm, cargo_type: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Weight (Tons)</label>
              <input
                type="number"
                step="0.5"
                value={createForm.cargo_weight}
                onChange={(e) => setCreateForm({ ...createForm, cargo_weight: parseFloat(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={createForm.priority}
                onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
              >
                {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30"
            >
              Create Manifest
            </button>
          </div>
        </form>
      </Modal>

      {/* Update Status Modal */}
      <Modal
        isOpen={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        title={`Update Shipment Status: ${activeShipment?.tracking_code}`}
        subtitle="Advance milestone checkpoint and broadcast alert."
      >
        <form onSubmit={handleUpdateStatus} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Shipment Status</label>
            <select
              value={statusForm.status}
              onChange={(e) => {
                const newSt = e.target.value;
                setStatusForm({
                  ...statusForm,
                  status: newSt,
                  progress: newSt === 'Delivered' ? 100 : statusForm.progress
                });
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
            >
              {SHIPMENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between font-semibold text-slate-700 mb-1">
              <span>Progress Percentage</span>
              <span className="font-mono text-blue-600 font-bold">{statusForm.progress}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={statusForm.progress}
              onChange={(e) => setStatusForm({ ...statusForm, progress: parseInt(e.target.value) })}
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Current Checkpoint / Location</label>
            <input
              type="text"
              placeholder="e.g. Suryapet Bypass Toll Plaza"
              value={statusForm.location}
              onChange={(e) => setStatusForm({ ...statusForm, location: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Audit Notes / Reason</label>
            <textarea
              rows="2"
              placeholder="e.g. Cleared commercial inspection without delay."
              value={statusForm.notes}
              onChange={(e) => setStatusForm({ ...statusForm, notes: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setStatusModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30"
            >
              Update Status
            </button>
          </div>
        </form>
      </Modal>

      {/* Shipment Milestones Timeline Modal */}
      <Modal
        isOpen={trackingModalOpen}
        onClose={() => setTrackingModalOpen(false)}
        title={`Audit Timeline: ${activeShipment?.tracking_code}`}
        subtitle={`Consignee: ${activeShipment?.customer_name} • Route: ${activeShipment?.origin} → ${activeShipment?.destination}`}
      >
        <div className="space-y-4">
          <div className="relative pl-6 border-l-2 border-blue-500 space-y-6 my-2">
            {activeShipment?.milestones?.length === 0 ? (
              <div className="text-slate-400 text-xs">No recorded checkpoint milestones</div>
            ) : (
              activeShipment?.milestones?.map((m, idx) => (
                <div key={idx} className="relative">
                  <div className="absolute -left-[31px] top-0 w-4 h-4 rounded-full bg-blue-600 ring-4 ring-blue-100" />
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">{m.status}</span>
                    <span className="text-slate-400 font-mono text-[11px]">{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="text-xs font-semibold text-blue-600 flex items-center gap-1 mt-0.5">
                    <MapPin size={12} />
                    <span>{m.location}</span>
                  </div>
                  {m.notes && <p className="text-xs text-slate-500 mt-1 leading-relaxed bg-slate-50 p-2 rounded-lg border border-slate-100">{m.notes}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
