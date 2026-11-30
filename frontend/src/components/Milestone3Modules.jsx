import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import Tilt3DCard from './Tilt3DCard';
import { apiRequest } from '../api';

const MAINT_CATEGORIES = [
  'Engine Servicing',
  'Oil Change',
  'Tyre Replacement',
  'Brake Inspection',
  'General Servicing',
  'Unexpected Repairs'
];

async function downloadBinaryReport(path, filename, token, onToast) {
  try {
    const res = await fetch(path, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onToast?.(`Downloaded ${filename}`);
  } catch (err) {
    onToast?.(err.message || 'Failed to download report');
  }
}

/* ============================================================================
   TASK 1: Maintenance Scheduling & Service History Module
   ============================================================================ */
export function MaintenanceManagementPage({ state, activeUser, token, onRefresh, onToast }) {
  const [summary, setSummary] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [historyData, setHistoryData] = useState(null);
  const [form, setForm] = useState({
    vehicle: state.vehicles[0]?.id || '',
    category: 'Engine Servicing',
    description: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    serviceCentre: 'Bengaluru Fleet Service Hub',
    estimatedCost: '4500',
    enterMaintenance: true
  });

  const canManage = ['admin', 'fleet_manager'].includes(activeUser?.role);

  const loadSummary = useCallback(async () => {
    try {
      const data = await apiRequest('/api/maintenance/summary', {}, token);
      setSummary(data);
    } catch {
      // Fallback computed from state
    }
  }, [token]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, state.maintenance]);

  const handleSchedule = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/maintenance/v2',
        {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            estimatedCost: Number(form.estimatedCost || 0)
          })
        },
        token
      );
      setShowModal(false);
      await onRefresh();
      await loadSummary();
      onToast('Maintenance scheduled and vehicle availability updated.');
    } catch (err) {
      onToast(err.message);
    }
  };

  const handleStatusChange = async (workOrderId, status) => {
    try {
      await apiRequest(
        `/api/maintenance/v2/${workOrderId}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        token
      );
      await onRefresh();
      await loadSummary();
      onToast(`Maintenance marked ${status}.`);
    } catch (err) {
      onToast(err.message);
    }
  };

  const openVehicleHistory = async (vehicleId) => {
    try {
      const data = await apiRequest(`/api/maintenance/history/${vehicleId}`, {}, token);
      setHistoryData(data);
    } catch (err) {
      onToast(err.message);
    }
  };

  const totalVehicles = summary?.totalVehicles ?? state.vehicles.length;
  const underMaint =
    summary?.underMaintenance ?? state.vehicles.filter((v) => v.status === 'In service').length;
  const upcoming = summary?.upcomingMaintenance ?? 0;
  const overdue = summary?.overdueMaintenance ?? 0;

  return (
    <div className="m3-stage-3d">
      <div className="workspace-heading">
        <div>
          <span>TASK 1 · PREVENTIVE &amp; CORRECTIVE CARE</span>
          <h1>Maintenance Management</h1>
          <p>
            Schedule servicing, track repair progress, inspect vehicle service history, and sync
            availability automatically.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="button button-primary m3-btn-3d"
            onClick={() => setShowModal(true)}
          >
            ＋ Schedule Maintenance
          </button>
        )}
      </div>

      <div className="workspace-stats m3-kpi-grid">
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Total Vehicles</span>
          <b>{totalVehicles}</b>
          <small>Registered fleet assets</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d warn">
          <span>Under Maintenance</span>
          <b>{underMaint}</b>
          <small>Blocked from trip assignment</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d info">
          <span>Upcoming Maintenance</span>
          <b>{upcoming}</b>
          <small>Due within 7 days</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d danger">
          <span>Overdue Maintenance</span>
          <b>{overdue}</b>
          <small>Past scheduled service date</small>
        </Tilt3DCard>
      </div>

      <section className="panel m3-panel-3d" style={{ marginBottom: 18 }}>
        <div className="panel-heading">
          <div>
            <h2>Registered Vehicles &amp; Availability</h2>
            <p>Click any vehicle to inspect its complete service history.</p>
          </div>
        </div>
        <div className="m3-vehicle-strip">
          {state.vehicles.map((v) => (
            <Tilt3DCard
              key={v.id}
              as="button"
              type="button"
              maxTilt={6}
              className={`m3-vehicle-chip ${v.status === 'In service' ? 'is-maint' : ''}`}
              onClick={() => openVehicleHistory(v.id)}
            >
              <div className="m3-chip-top">
                <b>{v.plate}</b>
                <span
                  className={`status-pill ${
                    v.status === 'In service'
                      ? 'delayed'
                      : v.status === 'Available'
                      ? 'available'
                      : 'on-route'
                  }`}
                >
                  {v.status === 'In service' ? 'Under Maintenance' : v.status}
                </span>
              </div>
              <small>
                {v.name} · {v.type}
              </small>
            </Tilt3DCard>
          ))}
        </div>
      </section>

      <section className="panel workspace-table m3-panel-3d">
        <div className="panel-heading">
          <div>
            <h2>Maintenance Records</h2>
            <p>Live work orders with status transitions and service centre tracking.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>WORK ORDER</th>
                <th>VEHICLE NUMBER</th>
                <th>CATEGORY</th>
                <th>SCHEDULED DATE</th>
                <th>SERVICE CENTRE</th>
                <th>EST. COST</th>
                <th>STATUS</th>
                <th>HISTORY</th>
              </tr>
            </thead>
            <tbody>
              {state.maintenance.map((m) => (
                <tr key={m.id}>
                  <td>
                    <b>{m.id}</b>
                  </td>
                  <td>
                    {m.vehiclePlate || m.vehicle} · <small>{m.name}</small>
                  </td>
                  <td>{m.category || m.service}</td>
                  <td>{m.scheduledDate || m.due}</td>
                  <td>{m.serviceCentre || 'Fleet Hub'}</td>
                  <td>₹{Number(m.estimatedCost || 0).toLocaleString()}</td>
                  <td>
                    {canManage ? (
                      <select
                        className="m3-inline-select"
                        value={m.status}
                        onChange={(e) => handleStatusChange(m.id, e.target.value)}
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    ) : (
                      <span className="status-pill">{m.status}</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="inline-action"
                      onClick={() => openVehicleHistory(m.vehicle)}
                    >
                      View History
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showModal && (
        <div className="modal-backdrop m3-modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card m3-modal-3d" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="dialog-kicker">MAINTENANCE SCHEDULER</span>
                <h2>Schedule Vehicle Maintenance</h2>
              </div>
              <button type="button" className="icon-close" onClick={() => setShowModal(false)}>
                ✕
              </button>
            </div>
            <form className="m3-form-grid" onSubmit={handleSchedule}>
              <label>
                Vehicle
                <select
                  value={form.vehicle}
                  onChange={(e) => setForm({ ...form, vehicle: e.target.value })}
                  required
                >
                  {state.vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate} — {v.name} ({v.status})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Maintenance Category
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  required
                >
                  {MAINT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Scheduled Date
                <input
                  type="date"
                  value={form.scheduledDate}
                  onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                  required
                />
              </label>
              <label>
                Estimated Cost (INR)
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={form.estimatedCost}
                  onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })}
                  required
                />
              </label>
              <label className="m3-span-2">
                Service Centre
                <input
                  type="text"
                  value={form.serviceCentre}
                  onChange={(e) => setForm({ ...form, serviceCentre: e.target.value })}
                  required
                />
              </label>
              <label className="m3-span-2">
                Maintenance Description
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Inspect brake pads, replace filters, diagnostics..."
                />
              </label>
              <label className="m3-checkbox m3-span-2">
                <input
                  type="checkbox"
                  checked={form.enterMaintenance}
                  onChange={(e) => setForm({ ...form, enterMaintenance: e.target.checked })}
                />
                <span>Put vehicle into maintenance immediately (blocks new trip assignments)</span>
              </label>
              <div className="modal-actions m3-span-2">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary">
                  Save Maintenance Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyData && (
        <div className="modal-backdrop m3-modal-backdrop" onClick={() => setHistoryData(null)}>
          <div className="modal-card m3-modal-3d wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="dialog-kicker">VEHICLE SERVICE HISTORY</span>
                <h2>
                  {historyData.vehicle.plate} · {historyData.vehicle.name}
                </h2>
                <small>
                  Total Maintenance Expense: ₹{Number(historyData.totalExpense || 0).toLocaleString()}
                </small>
              </div>
              <button type="button" className="icon-close" onClick={() => setHistoryData(null)}>
                ✕
              </button>
            </div>
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>DATE</th>
                    <th>CATEGORY</th>
                    <th>REPAIR DESCRIPTION</th>
                    <th>REPLACEMENT PARTS</th>
                    <th>EXPENSE</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {historyData.records.length ? (
                    historyData.records.map((r) => (
                      <tr key={r.id}>
                        <td>{r.id}</td>
                        <td>{r.completedDate || r.scheduledDate || r.due}</td>
                        <td>{r.category || r.service}</td>
                        <td>{r.description || '—'}</td>
                        <td>{r.replacementParts || 'Standard consumables'}</td>
                        <td>₹{Number(r.actualCost || r.estimatedCost || 0).toLocaleString()}</td>
                        <td>
                          <span className="status-pill">{r.status}</span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="empty-state">
                        No service history recorded for this vehicle.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   TASK 2: Driver Assignment System
   ============================================================================ */
export function DriverAssignmentPage({ activeUser, token, onRefresh, onToast }) {
  const [data, setData] = useState({
    assignments: [],
    drivers: [],
    availableDrivers: [],
    vehicles: [],
    assignableVehicles: [],
    trips: []
  });
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ driverId: '', vehicleId: '', tripId: '', notes: '' });

  const canAssign = ['admin', 'fleet_manager', 'dispatcher'].includes(activeUser?.role);

  const loadAssignments = useCallback(async () => {
    try {
      const res = await apiRequest('/api/assignments', {}, token);
      setData(res);
      setForm((prev) => ({
        ...prev,
        driverId: prev.driverId || res.availableDrivers[0]?.id || res.drivers[0]?.id || '',
        vehicleId: prev.vehicleId || res.assignableVehicles[0]?.id || '',
        tripId: prev.tripId || res.trips[0]?.id || ''
      }));
    } catch (err) {
      onToast?.(err.message);
    }
  }, [token, onToast]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const handleAssign = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/assignments', { method: 'POST', body: JSON.stringify(form) }, token);
      setShowModal(false);
      await loadAssignments();
      await onRefresh();
      onToast('Driver assigned successfully! Driver & vehicle statuses updated.');
    } catch (err) {
      onToast(err.message);
    }
  };

  const handleAssignmentStatus = async (id, status) => {
    try {
      await apiRequest(
        `/api/assignments/${id}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        token
      );
      await loadAssignments();
      await onRefresh();
      onToast(`Assignment marked ${status}.`);
    } catch (err) {
      onToast(err.message);
    }
  };

  return (
    <div className="m3-stage-3d">
      <div className="workspace-heading">
        <div>
          <span>TASK 2 · DISPATCH &amp; CONFLICT VALIDATION</span>
          <h1>Driver Assignment System</h1>
          <p>
            Match available drivers and operational vehicles to trips while preventing double-booking
            and maintenance conflicts.
          </p>
        </div>
        {canAssign && (
          <button
            type="button"
            className="button button-primary m3-btn-3d"
            onClick={() => setShowModal(true)}
          >
            ＋ Assign Driver
          </button>
        )}
      </div>

      <div className="workspace-stats m3-kpi-grid">
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Registered Drivers</span>
          <b>{data.drivers.length}</b>
          <small>{data.availableDrivers.length} available now</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d info">
          <span>Assignable Vehicles</span>
          <b>{data.assignableVehicles.length}</b>
          <small>Excludes maintenance &amp; active trips</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Active Assignments</span>
          <b>{data.assignments.filter((a) => a.status === 'Active').length}</b>
          <small>Drivers currently on trip</small>
        </Tilt3DCard>
      </div>

      <div className="m3-two-col">
        <section className="panel m3-panel-3d">
          <div className="panel-heading">
            <div>
              <h2>Registered Drivers</h2>
              <p>Availability, license info, and current vehicle/trip.</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>DRIVER</th>
                  <th>CONTACT</th>
                  <th>LICENSE</th>
                  <th>VEHICLE</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {data.drivers.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <b>{d.name}</b>
                      <br />
                      <small>{d.id}</small>
                    </td>
                    <td>{d.phone}</td>
                    <td>
                      {d.license}
                      <br />
                      <small>{d.licenseType}</small>
                    </td>
                    <td>{d.vehicle || 'Unassigned'}</td>
                    <td>
                      <span
                        className={`status-pill ${
                          d.status === 'Available'
                            ? 'available'
                            : d.status === 'On Trip'
                            ? 'on-route'
                            : 'delayed'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel m3-panel-3d">
          <div className="panel-heading">
            <div>
              <h2>Assignable Vehicles</h2>
              <p>Only operational, non-maintenance vehicles appear here.</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>REG. NUMBER</th>
                  <th>MODEL &amp; TYPE</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {data.assignableVehicles.length ? (
                  data.assignableVehicles.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <b>{v.plate}</b>
                        <br />
                        <small>{v.id}</small>
                      </td>
                      <td>
                        {v.name} ({v.type})
                      </td>
                      <td>
                        <span className="status-pill available">{v.status}</span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} className="empty-state">
                      All operational vehicles are currently allocated.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="panel workspace-table m3-panel-3d" style={{ marginTop: 18 }}>
        <div className="panel-heading">
          <div>
            <h2>Assignment History</h2>
            <p>Driver, assigned vehicle, trip route, assignment date, and completion status.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>DRIVER</th>
                <th>ASSIGNED VEHICLE</th>
                <th>TRIP</th>
                <th>ASSIGNMENT DATE</th>
                <th>STATUS</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.assignments.map((a) => (
                <tr key={a.id}>
                  <td>{a.id}</td>
                  <td>{a.driverName}</td>
                  <td>
                    {a.vehiclePlate} ({a.vehicleId})
                  </td>
                  <td>
                    {a.tripId} {a.tripRoute ? `· ${a.tripRoute}` : ''}
                  </td>
                  <td>{String(a.assignmentDate || '').slice(0, 10)}</td>
                  <td>
                    <span
                      className={`status-pill ${
                        a.status === 'Active' ? 'on-route' : a.status === 'Completed' ? 'available' : 'delayed'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td>
                    {canAssign && a.status === 'Active' && (
                      <button
                        type="button"
                        className="inline-action"
                        onClick={() => handleAssignmentStatus(a.id, 'Completed')}
                      >
                        Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showModal && (
        <div className="modal-backdrop m3-modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card m3-modal-3d" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="dialog-kicker">DRIVER ASSIGNMENT</span>
                <h2>Assign Driver to Vehicle &amp; Trip</h2>
              </div>
              <button type="button" className="icon-close" onClick={() => setShowModal(false)}>
                ✕
              </button>
            </div>
            <form className="m3-form-grid" onSubmit={handleAssign}>
              <label className="m3-span-2">
                Available Driver
                <select
                  value={form.driverId}
                  onChange={(e) => setForm({ ...form, driverId: e.target.value })}
                  required
                >
                  {data.drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id}) — {d.status}
                    </option>
                  ))}
                </select>
              </label>
              <label className="m3-span-2">
                Operational Vehicle
                <select
                  value={form.vehicleId}
                  onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
                  required
                >
                  {data.assignableVehicles.length ? (
                    data.assignableVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} — {v.name} ({v.status})
                      </option>
                    ))
                  ) : (
                    <option value="">No assignable vehicles available</option>
                  )}
                </select>
              </label>
              <label className="m3-span-2">
                Existing Trip
                <select
                  value={form.tripId}
                  onChange={(e) => setForm({ ...form, tripId: e.target.value })}
                  required
                >
                  {data.trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id}: {t.from} → {t.to} ({t.status})
                    </option>
                  ))}
                </select>
              </label>
              <label className="m3-span-2">
                Notes
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Dispatch instructions..."
                />
              </label>
              <div className="modal-actions m3-span-2">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary">
                  Confirm Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   TASK 3: Maintenance Alerts & Reports (+ PDF / Excel Export)
   ============================================================================ */
export function MaintenanceAlertsReportsPage({ state, activeUser, token, onRefresh, onToast }) {
  const [tab, setTab] = useState('alerts');
  const [alertsData, setAlertsData] = useState({ alerts: [], counts: {} });
  const [reportData, setReportData] = useState({ records: [], perVehicleExpenses: [], fleetTotalExpense: 0, counts: {} });
  const [filters, setFilters] = useState({
    vehicle: 'All',
    category: 'All',
    status: 'All',
    startDate: '',
    endDate: ''
  });

  const canManage = ['admin', 'fleet_manager'].includes(activeUser?.role);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await apiRequest('/api/maintenance/alerts', {}, token);
      setAlertsData(res);
    } catch (err) {
      onToast?.(err.message);
    }
  }, [token, onToast]);

  const loadReports = useCallback(async () => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'All') q.set(k, v);
    });
    try {
      const res = await apiRequest(`/api/maintenance/reports?${q.toString()}`, {}, token);
      setReportData(res);
    } catch (err) {
      onToast?.(err.message);
    }
  }, [filters, token, onToast]);

  useEffect(() => {
    loadAlerts();
    loadReports();
  }, [loadAlerts, loadReports]);

  const syncAlerts = async () => {
    try {
      await apiRequest('/api/maintenance/alerts/sync', { method: 'POST' }, token);
      await loadAlerts();
      await onRefresh();
      onToast('Maintenance schedules scanned for upcoming & overdue alerts.');
    } catch (err) {
      onToast(err.message);
    }
  };

  const resolveAlert = async (id) => {
    try {
      await apiRequest(
        `/api/maintenance/alerts/${id}`,
        { method: 'PATCH', body: JSON.stringify({ status: 'Resolved' }) },
        token
      );
      await loadAlerts();
      onToast('Alert marked Resolved.');
    } catch (err) {
      onToast(err.message);
    }
  };

  const exportParams = () => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'All') q.set(k, v);
    });
    return q.toString();
  };

  return (
    <div className="m3-stage-3d">
      <div className="workspace-heading">
        <div>
          <span>TASK 3 · ALERTS &amp; EXPENSE REPORTING</span>
          <h1>Maintenance Alerts &amp; Reports</h1>
          <p>
            Track upcoming and overdue servicing notifications, filter fleet maintenance costs, and
            export to PDF or Excel.
          </p>
        </div>
        <div className="m3-tab-pills">
          <button
            type="button"
            className={`button ${tab === 'alerts' ? 'button-primary' : 'button-outline'}`}
            onClick={() => setTab('alerts')}
          >
            Alerts ({(alertsData.counts?.upcoming || 0) + (alertsData.counts?.overdue || 0)})
          </button>
          <button
            type="button"
            className={`button ${tab === 'reports' ? 'button-primary' : 'button-outline'}`}
            onClick={() => setTab('reports')}
          >
            Maintenance Reports
          </button>
        </div>
      </div>

      {tab === 'alerts' ? (
        <>
          <div className="workspace-stats m3-kpi-grid">
            <Tilt3DCard as="article" className="m3-kpi-3d info">
              <span>Upcoming Alerts</span>
              <b>{alertsData.counts?.upcoming ?? 0}</b>
              <small>Service due within 7 days</small>
            </Tilt3DCard>
            <Tilt3DCard as="article" className="m3-kpi-3d danger">
              <span>Overdue Alerts</span>
              <b>{alertsData.counts?.overdue ?? 0}</b>
              <small>Immediate attention required</small>
            </Tilt3DCard>
            <Tilt3DCard as="article" className="m3-kpi-3d">
              <span>Resolved Alerts</span>
              <b>{alertsData.counts?.resolved ?? 0}</b>
              <small>Servicing confirmed complete</small>
            </Tilt3DCard>
          </div>

          <section className="panel workspace-table m3-panel-3d">
            <div className="panel-heading">
              <div>
                <h2>Maintenance Notifications</h2>
                <p>Generated automatically by Celery Beat or on-demand scan.</p>
              </div>
              {canManage && (
                <button type="button" className="button button-outline" onClick={syncAlerts}>
                  ↻ Scan Schedules
                </button>
              )}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ALERT ID</th>
                    <th>VEHICLE REG.</th>
                    <th>CATEGORY</th>
                    <th>DUE DATE</th>
                    <th>ALERT TYPE</th>
                    <th>STATUS</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {alertsData.alerts.length ? (
                    alertsData.alerts.map((a) => (
                      <tr key={a.id}>
                        <td>{a.id}</td>
                        <td>
                          <b>{a.vehiclePlate}</b> · <small>{a.vehicleName}</small>
                        </td>
                        <td>{a.category}</td>
                        <td>{a.scheduledDate}</td>
                        <td>{a.alertCategory}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              a.status === 'Overdue'
                                ? 'delayed'
                                : a.status === 'Resolved'
                                ? 'available'
                                : 'on-route'
                            }`}
                          >
                            {a.status}
                          </span>
                        </td>
                        <td>
                          {canManage && a.status !== 'Resolved' && (
                            <button
                              type="button"
                              className="inline-action"
                              onClick={() => resolveAlert(a.id)}
                            >
                              Mark Resolved
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="empty-state">
                        No maintenance alerts at this time.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <>
          <section className="panel m3-panel-3d m3-filter-bar">
            <select
              value={filters.vehicle}
              onChange={(e) => setFilters({ ...filters, vehicle: e.target.value })}
            >
              <option value="All">All Vehicles</option>
              {state.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.name}
                </option>
              ))}
            </select>
            <select
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value })}
            >
              <option value="All">All Categories</option>
              {MAINT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            >
              <option value="All">All Statuses</option>
              <option value="Scheduled">Scheduled</option>
              <option value="In Progress">In Progress</option>
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
              <option value="Overdue">Overdue</option>
            </select>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
            />
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
            />
            <button
              type="button"
              className="button button-outline"
              onClick={() =>
                downloadBinaryReport(
                  `/api/maintenance/reports/export?format=xlsx&${exportParams()}`,
                  'fleetflow-maintenance-report.xlsx',
                  token,
                  onToast
                )
              }
            >
              ↓ Export Excel
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() =>
                downloadBinaryReport(
                  `/api/maintenance/reports/export?format=pdf&${exportParams()}`,
                  'fleetflow-maintenance-report.pdf',
                  token,
                  onToast
                )
              }
            >
              ↓ Export PDF
            </button>
          </section>

          <div className="workspace-stats m3-kpi-grid">
            <Tilt3DCard as="article" className="m3-kpi-3d">
              <span>Fleet Total Expense</span>
              <b>₹{Number(reportData.fleetTotalExpense || 0).toLocaleString()}</b>
              <small>Across {reportData.records.length} records</small>
            </Tilt3DCard>
            <Tilt3DCard as="article" className="m3-kpi-3d info">
              <span>Scheduled / Pending</span>
              <b>{(reportData.counts?.scheduled || 0) + (reportData.counts?.inProgress || 0)}</b>
              <small>Active service pipeline</small>
            </Tilt3DCard>
            <Tilt3DCard as="article" className="m3-kpi-3d">
              <span>Completed</span>
              <b>{reportData.counts?.completed || 0}</b>
              <small>Closed service records</small>
            </Tilt3DCard>
            <Tilt3DCard as="article" className="m3-kpi-3d danger">
              <span>Overdue</span>
              <b>{reportData.counts?.overdue || 0}</b>
              <small>Missed scheduled date</small>
            </Tilt3DCard>
          </div>

          <section className="panel workspace-table m3-panel-3d">
            <div className="panel-heading">
              <div>
                <h2>Vehicle-Wise Maintenance Expenses</h2>
                <p>Aggregated maintenance cost per registered vehicle.</p>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>VEHICLE</th>
                    <th>SERVICES</th>
                    <th>ESTIMATED TOTAL</th>
                    <th>ACTUAL TOTAL</th>
                    <th>EFFECTIVE EXPENSE</th>
                  </tr>
                </thead>
                <tbody>
                  {reportData.perVehicleExpenses.map((v) => (
                    <tr key={v.vehicleId}>
                      <td>
                        <b>{v.plate}</b> · {v.name}
                      </td>
                      <td>{v.count}</td>
                      <td>₹{v.estimatedTotal.toLocaleString()}</td>
                      <td>₹{v.actualTotal.toLocaleString()}</td>
                      <td>
                        <b>₹{v.totalExpense.toLocaleString()}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/* ============================================================================
   TASK 4 & 5: Operational Analytics & Fleet Performance Dashboard (Recharts)
   ============================================================================ */
export function FleetPerformanceDashboard({ state, token, onToast }) {
  const [analytics, setAnalytics] = useState(null);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    vehicle: 'All',
    driver: 'All',
    tripStatus: 'All'
  });

  const loadAnalytics = useCallback(async () => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'All') q.set(k, v);
    });
    try {
      const res = await apiRequest(`/api/analytics/operational?${q.toString()}`, {}, token);
      setAnalytics(res);
    } catch (err) {
      onToast?.(err.message);
    }
  }, [filters, token, onToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (!analytics) {
    return (
      <div className="panel padded-panel m3-panel-3d">
        <p>Loading Pandas operational analytics...</p>
      </div>
    );
  }

  const { fleetSummary, driverSummary, tripPerformance, deliveryPerformance, driverPerformance, maintenanceAnalytics, distanceAnalytics, operationalInsights } = analytics;

  return (
    <div className="m3-stage-3d">
      <div className="workspace-heading">
        <div>
          <span>TASKS 4 &amp; 5 · PANDAS OPERATIONAL INTELLIGENCE</span>
          <h1>Fleet Performance Dashboard</h1>
          <p>
            Real-time vehicle utilisation, driver delivery efficiency, maintenance expenses, and
            operational insights.
          </p>
        </div>
      </div>

      <section className="panel m3-panel-3d m3-filter-bar">
        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
        />
        <input
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
        />
        <select
          value={filters.vehicle}
          onChange={(e) => setFilters({ ...filters, vehicle: e.target.value })}
        >
          <option value="All">All Vehicles</option>
          {state.vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.plate}
            </option>
          ))}
        </select>
        <select
          value={filters.driver}
          onChange={(e) => setFilters({ ...filters, driver: e.target.value })}
        >
          <option value="All">All Drivers</option>
          {state.drivers.map((d) => (
            <option key={d.id} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={filters.tripStatus}
          onChange={(e) => setFilters({ ...filters, tripStatus: e.target.value })}
        >
          <option value="All">All Trip Statuses</option>
          <option value="Delivered">Delivered</option>
          <option value="In transit">In transit</option>
          <option value="Delayed">Delayed</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </section>

      <div className="workspace-stats m3-kpi-grid">
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Total Vehicles</span>
          <b>{fleetSummary.totalVehicles}</b>
          <small>Utilisation: {fleetSummary.fleetUtilisationPct}%</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d info">
          <span>Active Vehicles</span>
          <b>{fleetSummary.activeVehicles}</b>
          <small>{fleetSummary.availableVehicles} available</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d warn">
          <span>Under Maintenance</span>
          <b>{fleetSummary.underMaintenance}</b>
          <small>Maintenance cost: ₹{maintenanceAnalytics.totalExpense.toLocaleString()}</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>On-Time Delivery</span>
          <b>{deliveryPerformance.onTimePct}%</b>
          <small>
            {deliveryPerformance.successful} delivered · {deliveryPerformance.delayed} delayed
          </small>
        </Tilt3DCard>
      </div>

      <div className="workspace-stats m3-kpi-grid">
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Registered Drivers</span>
          <b>{driverSummary.totalDrivers}</b>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d info">
          <span>Available Drivers</span>
          <b>{driverSummary.availableDrivers}</b>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Drivers On Trip</span>
          <b>{driverSummary.onTripDrivers}</b>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d warn">
          <span>Drivers Off Duty</span>
          <b>{driverSummary.offDutyDrivers}</b>
        </Tilt3DCard>
      </div>

      <div className="m3-charts-grid">
        <Tilt3DCard as="section" className="panel m3-chart-card" maxTilt={4}>
          <h3>Trip Performance</h3>
          <p>Completed, ongoing, delayed, and cancelled trips</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={tripPerformance.chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" />
                <XAxis dataKey="name" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                  {tripPerformance.chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tilt3DCard>

        <Tilt3DCard as="section" className="panel m3-chart-card" maxTilt={4}>
          <h3>Vehicle Utilisation</h3>
          <p>In use vs available vs maintenance ({fleetSummary.fleetUtilisationPct}% utilised)</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={analytics.vehicleUtilisationChart}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={4}
                >
                  {analytics.vehicleUtilisationChart.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Tilt3DCard>

        <Tilt3DCard as="section" className="panel m3-chart-card" maxTilt={4}>
          <h3>Driver Performance</h3>
          <p>Completed trips, successful deliveries, and delays</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={driverPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" />
                <XAxis dataKey="driverName" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="completedTrips" name="Completed" fill="#2d7a55" radius={[6, 6, 0, 0]} />
                <Bar dataKey="successfulDeliveries" name="On-Time" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="delayedDeliveries" name="Delayed" fill="#d97706" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tilt3DCard>

        <Tilt3DCard as="section" className="panel m3-chart-card" maxTilt={4}>
          <h3>Maintenance &amp; Distance Analytics</h3>
          <p>Total Trip Distance: {distanceAnalytics.totalTripDistanceKm} km</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={distanceAnalytics.perVehicle}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" />
                <XAxis dataKey="plate" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="tripDistanceKm" name="Trip Distance (km)" fill="#1c6b43" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tilt3DCard>
      </div>

      <div className="m3-insights-grid">
        <Tilt3DCard as="article" className="panel m3-insight-card" maxTilt={5}>
          <span className="dialog-kicker">FREQUENT MAINTENANCE</span>
          <h3>High-Service Vehicles</h3>
          {operationalInsights.frequentMaintenanceVehicles.length ? (
            operationalInsights.frequentMaintenanceVehicles.map((v) => (
              <p key={v.vehicleId}>
                <b>{v.plate}</b> ({v.name}) — {v.serviceCount} service orders
              </p>
            ))
          ) : (
            <p>All vehicles within normal service frequency.</p>
          )}
        </Tilt3DCard>

        <Tilt3DCard as="article" className="panel m3-insight-card" maxTilt={5}>
          <span className="dialog-kicker">DELIVERY DELAYS</span>
          <h3>Drivers Needing Review</h3>
          {operationalInsights.delayedDrivers.length ? (
            operationalInsights.delayedDrivers.map((d) => (
              <p key={d.driverId}>
                <b>{d.driverName}</b> — {d.delayedDeliveries} delayed deliveries ({d.onTimeRate}% on-time)
              </p>
            ))
          ) : (
            <p>No drivers exceeding delay thresholds.</p>
          )}
        </Tilt3DCard>

        <Tilt3DCard as="article" className="panel m3-insight-card" maxTilt={5}>
          <span className="dialog-kicker">ROUTE BOTTLENECKS</span>
          <h3>Delayed Corridors</h3>
          {operationalInsights.poorPerformanceRoutes.length ? (
            operationalInsights.poorPerformanceRoutes.map((r) => (
              <p key={r.tripId}>
                <b>{r.route}</b> ({r.driver}) — ETA {r.eta}
              </p>
            ))
          ) : (
            <p>No delayed routes detected.</p>
          )}
        </Tilt3DCard>
      </div>
    </div>
  );
}

/* ============================================================================
   TASK 6: Fuel Monitoring Analytics
   ============================================================================ */
export function FuelMonitoringPage({ activeUser, token, onRefresh, onToast }) {
  const [data, setData] = useState({ transactions: [], vehicles: [], summary: {}, vehicleAnalytics: [] });
  const [filters, setFilters] = useState({ vehicle: 'All', fuelType: 'All', startDate: '', endDate: '' });
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    vehicleId: '',
    fuelType: 'Diesel',
    quantityLiters: '40',
    pricePerLitre: '91.5',
    refuellingDate: new Date().toISOString().slice(0, 10),
    odometerKm: '',
    notes: ''
  });

  const canManage = ['admin', 'fleet_manager', 'dispatcher'].includes(activeUser?.role);

  const loadFuel = useCallback(async () => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'All') q.set(k, v);
    });
    try {
      const res = await apiRequest(`/api/fuel?${q.toString()}`, {}, token);
      setData(res);
      setForm((prev) => ({
        ...prev,
        vehicleId: prev.vehicleId || res.vehicles[0]?.id || ''
      }));
    } catch (err) {
      onToast?.(err.message);
    }
  }, [filters, token, onToast]);

  useEffect(() => {
    loadFuel();
  }, [loadFuel]);

  const calculatedTotal = (Number(form.quantityLiters || 0) * Number(form.pricePerLitre || 0)).toFixed(2);

  const handleSaveFuel = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/fuel',
        {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            quantityLiters: Number(form.quantityLiters),
            pricePerLitre: Number(form.pricePerLitre),
            odometerKm: Number(form.odometerKm || 0)
          })
        },
        token
      );
      setShowModal(false);
      await loadFuel();
      await onRefresh();
      onToast('Fuel transaction saved and analytics updated.');
    } catch (err) {
      onToast(err.message);
    }
  };

  return (
    <div className="m3-stage-3d">
      <div className="workspace-heading">
        <div>
          <span>TASK 6 · FUEL CONSUMPTION &amp; EFFICIENCY</span>
          <h1>Fuel Monitoring Analytics</h1>
          <p>
            Record refuelling transactions, calculate fleet fuel expenditure, and monitor km/L
            efficiency per vehicle.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="button button-primary m3-btn-3d"
            onClick={() => setShowModal(true)}
          >
            ＋ Add Fuel Record
          </button>
        )}
      </div>

      <section className="panel m3-panel-3d m3-filter-bar">
        <select
          value={filters.vehicle}
          onChange={(e) => setFilters({ ...filters, vehicle: e.target.value })}
        >
          <option value="All">All Vehicles</option>
          {data.vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.plate} — {v.name}
            </option>
          ))}
        </select>
        <select
          value={filters.fuelType}
          onChange={(e) => setFilters({ ...filters, fuelType: e.target.value })}
        >
          <option value="All">All Fuel Types</option>
          <option value="Diesel">Diesel</option>
          <option value="Petrol">Petrol</option>
          <option value="CNG">CNG</option>
          <option value="Electric">Electric</option>
        </select>
        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
        />
        <input
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
        />
        <button
          type="button"
          className="button button-outline"
          onClick={() =>
            downloadBinaryReport('/api/fuel/export?format=xlsx', 'fleetflow-fuel-report.xlsx', token, onToast)
          }
        >
          ↓ Excel
        </button>
        <button
          type="button"
          className="button button-outline"
          onClick={() =>
            downloadBinaryReport('/api/fuel/export?format=pdf', 'fleetflow-fuel-report.pdf', token, onToast)
          }
        >
          ↓ PDF
        </button>
      </section>

      <div className="workspace-stats m3-kpi-grid">
        <Tilt3DCard as="article" className="m3-kpi-3d">
          <span>Total Fuel Consumed</span>
          <b>{data.summary?.totalLiters ?? 0} L</b>
          <small>{data.summary?.transactionCount ?? 0} refuelling logs</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d warn">
          <span>Total Fuel Expenditure</span>
          <b>₹{Number(data.summary?.totalExpenditure || 0).toLocaleString()}</b>
          <small>Avg ₹{data.summary?.avgPricePerLitre ?? 0}/L</small>
        </Tilt3DCard>
        <Tilt3DCard as="article" className="m3-kpi-3d info">
          <span>Fleet Fuel Efficiency</span>
          <b>{data.summary?.fleetEfficiencyKmPerL ?? 0} km/L</b>
          <small>Distance per litre</small>
        </Tilt3DCard>
      </div>

      <div className="m3-charts-grid">
        <Tilt3DCard as="section" className="panel m3-chart-card" maxTilt={4}>
          <h3>Vehicle-Wise Fuel Expenses (INR)</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.vehicleAnalytics}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" />
                <XAxis dataKey="plate" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="totalExpenditure" name="Expenditure (₹)" fill="#2d7a55" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tilt3DCard>

        <Tilt3DCard as="section" className="panel m3-chart-card" maxTilt={4}>
          <h3>Fuel Efficiency (km/L) &amp; Consumption</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.vehicleAnalytics}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" />
                <XAxis dataKey="plate" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="efficiencyKmPerL" name="Efficiency (km/L)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="totalLiters" name="Consumed (L)" fill="#d97706" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tilt3DCard>
      </div>

      <section className="panel workspace-table m3-panel-3d" style={{ marginTop: 18 }}>
        <div className="panel-heading">
          <div>
            <h2>Fuel Transaction History</h2>
            <p>All refuelling records with auto-calculated total expenditure.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>VEHICLE NUMBER</th>
                <th>FUEL TYPE</th>
                <th>QUANTITY</th>
                <th>PRICE / L</th>
                <th>TOTAL EXPENDITURE</th>
                <th>DATE</th>
              </tr>
            </thead>
            <tbody>
              {data.transactions.map((t) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td>
                    <b>{t.vehiclePlate}</b> · <small>{t.vehicleName}</small>
                  </td>
                  <td>{t.fuelType}</td>
                  <td>{t.quantityLiters} L</td>
                  <td>₹{t.pricePerLitre}</td>
                  <td>
                    <b>₹{Number(t.totalExpenditure).toLocaleString()}</b>
                  </td>
                  <td>{t.refuellingDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showModal && (
        <div className="modal-backdrop m3-modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card m3-modal-3d" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="dialog-kicker">FUEL ENTRY</span>
                <h2>Add Fuel Transaction</h2>
              </div>
              <button type="button" className="icon-close" onClick={() => setShowModal(false)}>
                ✕
              </button>
            </div>
            <form className="m3-form-grid" onSubmit={handleSaveFuel}>
              <label>
                Vehicle
                <select
                  value={form.vehicleId}
                  onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
                  required
                >
                  {data.vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate} — {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Fuel Type
                <select
                  value={form.fuelType}
                  onChange={(e) => setForm({ ...form, fuelType: e.target.value })}
                >
                  <option value="Diesel">Diesel</option>
                  <option value="Petrol">Petrol</option>
                  <option value="CNG">CNG</option>
                  <option value="Electric">Electric</option>
                </select>
              </label>
              <label>
                Fuel Quantity (Litres)
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={form.quantityLiters}
                  onChange={(e) => setForm({ ...form, quantityLiters: e.target.value })}
                  required
                />
              </label>
              <label>
                Price per Litre (INR)
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={form.pricePerLitre}
                  onChange={(e) => setForm({ ...form, pricePerLitre: e.target.value })}
                  required
                />
              </label>
              <label>
                Refuelling Date
                <input
                  type="date"
                  value={form.refuellingDate}
                  onChange={(e) => setForm({ ...form, refuellingDate: e.target.value })}
                  required
                />
              </label>
              <label>
                Odometer (km)
                <input
                  type="number"
                  value={form.odometerKm}
                  onChange={(e) => setForm({ ...form, odometerKm: e.target.value })}
                  placeholder="Optional"
                />
              </label>
              <div className="m3-calc-banner m3-span-2">
                <span>Calculated Total Expenditure</span>
                <b>₹{Number(calculatedTotal).toLocaleString()}</b>
              </div>
              <div className="modal-actions m3-span-2">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary">
                  Save Fuel Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   TASK 7: Celery & Redis Background Jobs Console
   ============================================================================ */
export function BackgroundJobsPage({ token, onRefresh, onToast }) {
  const [status, setStatus] = useState({
    redisConnected: false,
    brokerUrl: '',
    beatSchedule: [],
    recentLogs: [],
    periodicReports: []
  });

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiRequest('/api/jobs/status', {}, token);
      setStatus(res);
    } catch (err) {
      onToast?.(err.message);
    }
  }, [token, onToast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const triggerJob = async (jobName) => {
    try {
      const res = await apiRequest(`/api/jobs/trigger/${jobName}`, { method: 'POST' }, token);
      await loadStatus();
      await onRefresh();
      onToast(`Job '${jobName}' executed (${res.log?.mode}).`);
    } catch (err) {
      onToast(err.message);
    }
  };

  return (
    <div className="m3-stage-3d">
      <div className="workspace-heading">
        <div>
          <span>TASK 7 · CELERY, REDIS &amp; CELERY BEAT</span>
          <h1>Background Jobs &amp; Automation</h1>
          <p>
            Automated maintenance schedule checks, alert generation, periodic reports, and analytics
            snapshots.
          </p>
        </div>
        <span className={`ws-pill ${status.redisConnected ? 'online' : 'offline'}`}>
          ● {status.redisConnected ? 'Redis Broker Connected' : 'Redis Offline (Local Fallback Active)'}
        </span>
      </div>

      <div className="m3-charts-grid">
        {status.beatSchedule.map((job) => (
          <Tilt3DCard key={job.name} as="article" className="panel m3-chart-card" maxTilt={6}>
            <span className="dialog-kicker">CRON: {job.cron}</span>
            <h3>{job.name}</h3>
            <p>Task: {job.task}</p>
            <button
              type="button"
              className="button button-primary"
              style={{ marginTop: 10 }}
              onClick={() => triggerJob(job.task)}
            >
              ▶ Run Task Now
            </button>
          </Tilt3DCard>
        ))}
      </div>

      <section className="panel workspace-table m3-panel-3d" style={{ marginTop: 18 }}>
        <div className="panel-heading">
          <div>
            <h2>Recent Background Job Executions</h2>
            <p>Includes Celery worker dispatches and resilient local fallback runs.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>JOB ID</th>
                <th>TASK</th>
                <th>MODE</th>
                <th>STATUS</th>
                <th>TIMESTAMP</th>
                <th>SUMMARY</th>
              </tr>
            </thead>
            <tbody>
              {status.recentLogs.length ? (
                status.recentLogs.map((l) => (
                  <tr key={l.id}>
                    <td>{l.id}</td>
                    <td>
                      <b>{l.jobName}</b>
                    </td>
                    <td>{l.mode}</td>
                    <td>
                      <span className="status-pill available">{l.status}</span>
                    </td>
                    <td>{l.ranAt}</td>
                    <td>
                      <small>{l.summary}</small>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="empty-state">
                    Trigger any Celery Beat task above to see live execution logs.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
