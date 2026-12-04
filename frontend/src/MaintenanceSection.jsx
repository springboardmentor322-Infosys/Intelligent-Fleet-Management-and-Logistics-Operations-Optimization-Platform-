import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  Download,
  RefreshCcw,
  Search,
  Truck,
  Wrench,
  X,
} from "lucide-react";
import api from "./api";
import "./MaintenanceSection.css";

const transitions = {
  SCHEDULED: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

const categories = [
  "Engine Servicing",
  "Oil Change",
  "Tyre Replacement",
  "Brake Inspection",
  "General Servicing",
  "Unexpected Repairs",
];

const unavailableVehicleStatuses = new Set([
  "IN_USE",
  "MAINTENANCE",
  "UNDER_MAINTENANCE",
]);

function authHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function requestMessage(error, fallback) {
  if (error.response?.status === 401) return "Your session expired. Sign in again.";
  if (error.response?.status === 403) return "You do not have permission to perform this action.";
  if (!error.response) return "Cannot reach the FleetFlow API. Check that the backend is running.";
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : fallback;
}

function formatStatus(status) {
  return (status || "UNKNOWN").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "—";
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleDateString();
}

function currency(value) {
  return value == null
    ? "—"
    : Number(value).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function emptyForm() {
  return {
    vehicle_id: "",
    maintenance_type: "",
    description: "",
    service_center: "",
    scheduled_date: "",
    cost: "",
  };
}

function MaintenanceSection({ vehicles = [], user, onRefresh }) {
  const canManage = ["ADMIN", "FLEET_MANAGER"].includes(user?.role);
  const [records, setRecords] = useState([]);
  const [alerts, setAlerts] = useState(null);
  const [trips, setTrips] = useState([]);
  const [historyRecords, setHistoryRecords] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    vehicle: "ALL",
    category: "ALL",
    status: "ALL",
    from: "",
    to: "",
  });
  const [form, setForm] = useState(emptyForm);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tripLoadError, setTripLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");
    const requests = [
      api.get("/maintenance", { headers: authHeaders() }),
      api.get("/maintenance/alerts", { headers: authHeaders() }),
    ];
    if (canManage) requests.push(api.get("/trips", { headers: authHeaders() }));
    const results = await Promise.allSettled(requests);
    if (results[0].status === "fulfilled") {
      setRecords(Array.isArray(results[0].value.data) ? results[0].value.data : []);
    } else {
      setRecords([]);
      setError(requestMessage(results[0].reason, "Maintenance records could not be loaded."));
    }
    if (results[1].status === "fulfilled") {
      setAlerts(results[1].value.data);
    } else {
      setAlerts(null);
      setError((current) => [
        current,
        requestMessage(results[1].reason, "Maintenance alerts could not be loaded."),
      ].filter(Boolean).join(" "));
    }
    if (canManage) {
      if (results[2].status === "fulfilled") {
        setTrips(Array.isArray(results[2].value.data) ? results[2].value.data : []);
        setTripLoadError("");
      } else {
        setTrips([]);
        setTripLoadError(requestMessage(results[2].reason, "Vehicle trip availability could not be verified."));
        setError((current) => [
          current,
          requestMessage(results[2].reason, "Vehicle trip availability could not be verified."),
        ].filter(Boolean).join(" "));
      }
    }
    setLoading(false);
  }, [canManage]);

  useEffect(() => {
    const timer = window.setTimeout(loadRecords, 0);
    return () => window.clearTimeout(timer);
  }, [loadRecords]);

  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles]
  );
  const eligibleVehicles = useMemo(() => {
    if (tripLoadError) return [];
    const busyVehicleIds = new Set(
      trips
        .filter((trip) => trip.status === "IN_PROGRESS")
        .map((trip) => trip.vehicle_id)
    );
    return vehicles.filter((vehicle) => (
      !unavailableVehicleStatuses.has(vehicle.status)
      && !busyVehicleIds.has(vehicle.id)
    ));
  }, [tripLoadError, trips, vehicles]);

  const filteredRecords = useMemo(() => records.filter((record) => {
    const vehicle = vehicleById.get(record.vehicle_id);
    const registration = vehicle?.registration_number || `Vehicle #${record.vehicle_id}`;
    if (filters.search && !registration.toLowerCase().includes(filters.search.toLowerCase())) return false;
    if (filters.vehicle !== "ALL" && record.vehicle_id !== Number(filters.vehicle)) return false;
    if (filters.category !== "ALL" && record.maintenance_type !== filters.category) return false;
    if (filters.status !== "ALL" && record.status !== filters.status) return false;
    if (filters.from && record.service_date < filters.from) return false;
    if (filters.to && record.service_date > filters.to) return false;
    return true;
  }), [filters, records, vehicleById]);

  const report = useMemo(() => {
    const totalCost = filteredRecords.reduce(
      (sum, record) => sum + (record.cost == null ? 0 : Number(record.cost)),
      0
    );
    const vehiclesWithRecords = new Map();
    filteredRecords.forEach((record) => {
      const current = vehiclesWithRecords.get(record.vehicle_id) || 0;
      vehiclesWithRecords.set(
        record.vehicle_id,
        current + (record.cost == null ? 0 : Number(record.cost))
      );
    });
    return {
      totalCost,
      scheduled: filteredRecords.filter((record) => record.status === "SCHEDULED").length,
      pending: filteredRecords.filter((record) => ["SCHEDULED", "IN_PROGRESS"].includes(record.status)).length,
      completed: filteredRecords.filter((record) => record.status === "COMPLETED").length,
      vehicleCosts: [...vehiclesWithRecords.entries()]
        .map(([vehicleId, cost]) => ({
          vehicleId,
          registration: vehicleById.get(vehicleId)?.registration_number || `Vehicle #${vehicleId}`,
          cost,
        }))
        .sort((first, second) => second.cost - first.cost),
    };
  }, [filteredRecords, vehicleById]);

  const setFilter = (name, value) => {
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const updateFormField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const submitRecord = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const payload = {
      vehicle_id: Number(form.vehicle_id),
      maintenance_type: form.maintenance_type,
      description: form.description.trim(),
      service_center: form.service_center.trim(),
      service_date: form.scheduled_date,
      due_date: form.scheduled_date,
      cost: Number(form.cost),
    };
    try {
      await api.post("/maintenance", payload, { headers: authHeaders() });
      setForm(emptyForm());
      setNotice("Maintenance has been scheduled.");
      await Promise.all([loadRecords(), onRefresh?.()]);
    } catch (requestError) {
      setError(requestMessage(requestError, "Maintenance could not be scheduled."));
    } finally {
      setSubmitting(false);
    }
  };

  const changeStatus = async (record, nextStatus) => {
    setUpdatingId(record.id);
    setError("");
    setNotice("");
    try {
      await api.patch(
        `/maintenance/${record.id}`,
        { status: nextStatus },
        { headers: authHeaders() }
      );
      setNotice(`Maintenance record #${record.id} is now ${formatStatus(nextStatus)}.`);
      await Promise.all([loadRecords(), onRefresh?.()]);
    } catch (requestError) {
      setError(requestMessage(requestError, "Maintenance status could not be updated."));
    } finally {
      setUpdatingId(null);
    }
  };

  const openHistory = async (record) => {
    setSelectedRecord(record);
    setHistoryLoading(true);
    setHistoryRecords([]);
    setHistoryError("");
    try {
      const response = await api.get("/maintenance", {
        headers: authHeaders(),
        params: { vehicle_id: record.vehicle_id },
      });
      setHistoryRecords(Array.isArray(response.data) ? response.data : []);
    } catch (requestError) {
      setHistoryError(requestMessage(requestError, "Vehicle service history could not be loaded."));
    } finally {
      setHistoryLoading(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      [
        "Record ID",
        "Vehicle",
        "Category",
        "Scheduled date",
        "Service centre",
        "Description",
        "Recorded cost (estimated and actual are not distinguished)",
        "Status",
      ],
      ...filteredRecords.map((record) => [
        record.id,
        vehicleById.get(record.vehicle_id)?.registration_number || `Vehicle #${record.vehicle_id}`,
        record.maintenance_type,
        record.service_date,
        record.service_center || "",
        record.description,
        record.cost ?? "",
        record.status,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fleetflow-maintenance-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const selectedHistory = selectedRecord
    ? [...historyRecords]
      .sort((first, second) => second.service_date.localeCompare(first.service_date))
    : [];
  const maintenanceVehicleIds = new Set([
    ...vehicles
      .filter((vehicle) => unavailableVehicleStatuses.has(vehicle.status))
      .map((vehicle) => vehicle.id),
    ...records
      .filter((record) => record.status === "IN_PROGRESS")
      .map((record) => record.vehicle_id),
  ]);
  const upcomingCount = alerts?.upcoming_count ?? 0;
  const overdueCount = alerts?.overdue_count ?? 0;

  return (
    <section className="maintenance-page" aria-labelledby="maintenance-title">
      <header className="maintenance-header">
        <div className="maintenance-title-wrap">
          <span className="maintenance-title-icon"><Wrench size={21} /></span>
          <div>
            <p className="maintenance-eyebrow">FLEET CARE</p>
            <h1 id="maintenance-title">Maintenance Management</h1>
            <p>Schedule service, monitor alerts, and review vehicle service history.</p>
          </div>
        </div>
        <button className="maintenance-button secondary" type="button" onClick={loadRecords} disabled={loading}>
          <RefreshCcw size={16} /> Refresh
        </button>
      </header>

      {error && <p className="maintenance-message error" role="alert">{error}</p>}
      {notice && <p className="maintenance-message success" role="status">{notice}</p>}

      <section className="maintenance-summary" aria-label="Maintenance summary">
        <article className="maintenance-summary-card blue">
          <span className="maintenance-summary-icon"><Truck size={20} /></span>
          <span className="maintenance-summary-label">Total Vehicles</span>
          <strong>{vehicles.length}</strong>
          <small>Vehicles in your authorized view</small>
        </article>
        <article className="maintenance-summary-card orange">
          <span className="maintenance-summary-icon"><Wrench size={20} /></span>
          <span className="maintenance-summary-label">Vehicles Under Maintenance</span>
          <strong>{maintenanceVehicleIds.size}</strong>
          <small>Marked unavailable for service</small>
        </article>
        <article className="maintenance-summary-card cyan">
          <span className="maintenance-summary-icon"><CalendarDays size={20} /></span>
          <span className="maintenance-summary-label">Upcoming Maintenance</span>
          <strong>{alerts ? upcomingCount : "—"}</strong>
          <small>Scheduled and due within 30 days</small>
        </article>
        <article className="maintenance-summary-card red">
          <span className="maintenance-summary-icon"><AlertTriangle size={20} /></span>
          <span className="maintenance-summary-label">Overdue Maintenance</span>
          <strong>{alerts ? overdueCount : "—"}</strong>
          <small>Scheduled with a past due date</small>
        </article>
      </section>

      {canManage && (
        <article className="maintenance-panel">
          <div className="maintenance-panel-heading">
            <div>
              <h2><CalendarDays size={18} /> Schedule Maintenance</h2>
              <p>Plan a service visit for an eligible vehicle.</p>
            </div>
          </div>
          {tripLoadError && (
            <p className="maintenance-message error" role="alert">
              Scheduling is unavailable until vehicle trip availability can be verified: {tripLoadError}
            </p>
          )}
          {eligibleVehicles.length === 0 ? (
            <p className="maintenance-empty">
              {vehicles.length === 0
                ? "No vehicles are available in this account."
                : "There are no currently eligible vehicles to schedule. Vehicles on active trips or already in maintenance are excluded."}
            </p>
          ) : (
            <form className="maintenance-form" onSubmit={submitRecord}>
              <label>
                <span>Vehicle</span>
                <select
                  required
                  value={form.vehicle_id}
                  onChange={(event) => updateFormField("vehicle_id", event.target.value)}
                >
                  <option value="">Select vehicle</option>
                  {eligibleVehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.registration_number} · {vehicle.vehicle_type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Maintenance category</span>
                <select
                  required
                  value={form.maintenance_type}
                  onChange={(event) => updateFormField("maintenance_type", event.target.value)}
                >
                  <option value="">Select category</option>
                  {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </label>
              <label>
                <span>Scheduled date</span>
                <input
                  required
                  type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    value={form.scheduled_date}
                  onChange={(event) => updateFormField("scheduled_date", event.target.value)}
                />
              </label>
              <label>
                <span>Service centre</span>
                <input
                  required
                  minLength={2}
                  maxLength={200}
                  value={form.service_center}
                  onChange={(event) => updateFormField("service_center", event.target.value)}
                  placeholder="Service centre name"
                />
              </label>
              <label>
                <span>Estimated maintenance cost</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.cost}
                  onChange={(event) => updateFormField("cost", event.target.value)}
                  placeholder="0.00"
                />
              </label>
              <label className="maintenance-form-wide">
                <span>Maintenance description</span>
                <textarea
                  required
                  minLength={2}
                  maxLength={1000}
                  rows={3}
                  value={form.description}
                  onChange={(event) => updateFormField("description", event.target.value)}
                  placeholder="Describe the planned service or repair"
                />
              </label>
              <div className="maintenance-form-actions">
                <button
                  className="maintenance-button secondary"
                  type="button"
                  onClick={() => setForm(emptyForm())}
                  disabled={submitting}
                >
                  Reset
                </button>
                <button className="maintenance-button primary" type="submit" disabled={submitting || Boolean(tripLoadError)}>
                  <CalendarDays size={16} /> {submitting ? "Scheduling…" : "Schedule Maintenance"}
                </button>
              </div>
            </form>
          )}
        </article>
      )}

      <article className="maintenance-panel">
        <div className="maintenance-panel-heading maintenance-record-heading">
          <div>
            <h2><ClipboardList size={18} /> Maintenance Records</h2>
            <p>Search and filter the maintenance records available to your role.</p>
          </div>
          {canManage && (
            <button className="maintenance-button secondary" type="button" onClick={exportCsv} disabled={!filteredRecords.length}>
              <Download size={16} /> Export CSV
            </button>
          )}
        </div>
        <div className="maintenance-filters">
          <label className="maintenance-search">
            <span>Search vehicle</span>
            <span className="maintenance-search-control">
              <Search size={15} />
              <input
                value={filters.search}
                onChange={(event) => setFilter("search", event.target.value)}
                placeholder="Registration number"
              />
            </span>
          </label>
          <label>
            <span>Vehicle</span>
            <select value={filters.vehicle} onChange={(event) => setFilter("vehicle", event.target.value)}>
              <option value="ALL">All vehicles</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>{vehicle.registration_number}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Category</span>
            <select value={filters.category} onChange={(event) => setFilter("category", event.target.value)}>
              <option value="ALL">All categories</option>
              {[...new Set(records.map((record) => record.maintenance_type))].sort().map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Status</span>
            <select value={filters.status} onChange={(event) => setFilter("status", event.target.value)}>
              <option value="ALL">All statuses</option>
              {Object.keys(transitions).map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
            </select>
          </label>
          <label>
            <span>From date</span>
            <input type="date" value={filters.from} onChange={(event) => setFilter("from", event.target.value)} />
          </label>
          <label>
            <span>To date</span>
            <input
              type="date"
              min={filters.from || undefined}
              value={filters.to}
              onChange={(event) => setFilter("to", event.target.value)}
            />
          </label>
        </div>

        {loading ? (
          <p className="maintenance-empty" role="status">Loading maintenance records…</p>
        ) : filteredRecords.length === 0 ? (
          <p className="maintenance-empty" role="status">
            {records.length
              ? "No maintenance records match these filters."
              : "No maintenance records have been recorded for the vehicles visible to you."}
          </p>
        ) : (
          <div className="maintenance-table-wrap">
            <table className="maintenance-table">
              <thead>
                <tr>
                  <th>RECORD ID</th>
                  <th>VEHICLE</th>
                  <th>CATEGORY</th>
                  <th>SCHEDULED DATE</th>
                  <th>SERVICE CENTRE</th>
                  <th>EST. COST</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id}>
                    <td>#{record.id}</td>
                    <td className="maintenance-registration">
                      {vehicleById.get(record.vehicle_id)?.registration_number || `Vehicle #${record.vehicle_id}`}
                    </td>
                    <td>{record.maintenance_type}</td>
                    <td>{formatDate(record.service_date)}</td>
                    <td>{record.service_center || "Not recorded"}</td>
                    <td>{currency(record.cost)}</td>
                    <td><span className={`maintenance-status status-${record.status.toLowerCase()}`}>{formatStatus(record.status)}</span></td>
                    <td>
                      <div className="maintenance-row-actions">
                        <button
                          className="maintenance-link-button"
                          type="button"
                          onClick={() => openHistory(record)}
                        >
                          View history
                        </button>
                        {canManage && transitions[record.status]?.length > 0 && (
                          <select
                            aria-label={`Update maintenance record ${record.id} status`}
                            value=""
                            disabled={updatingId === record.id}
                            onChange={(event) => {
                              if (event.target.value) changeStatus(record, event.target.value);
                            }}
                          >
                            <option value="">Update status</option>
                            {transitions[record.status].map((status) => (
                              <option key={status} value={status}>{formatStatus(status)}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <article className="maintenance-panel">
        <div className="maintenance-panel-heading">
          <div>
            <h2><CircleDollarSign size={18} /> Maintenance Reports</h2>
            <p>Summary follows the selected vehicle, category, status, and date filters above.</p>
          </div>
        </div>
        <div className="maintenance-report-metrics">
          <div><span>Scheduled</span><strong>{report.scheduled}</strong></div>
          <div><span>Pending</span><strong>{report.pending}</strong></div>
          <div><span>Completed / resolved</span><strong>{report.completed}</strong></div>
          <div><span>Recorded cost total</span><strong>{currency(report.totalCost)}</strong></div>
        </div>
        <div className="maintenance-expense-list">
          <h3><Clock3 size={16} /> Vehicle-wise recorded expenses</h3>
          {report.vehicleCosts.length ? (
            <ul>
              {report.vehicleCosts.map((item) => (
                <li key={item.vehicleId}>
                  <span>{item.registration}</span>
                  <strong>{currency(item.cost)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="maintenance-empty compact">No cost entries match the selected report filters.</p>
          )}
        </div>
        <p className="maintenance-note">
          Cost summaries use the existing maintenance cost field. The system does not separately record estimates, actual expenses, or replacement parts.
        </p>
      </article>

      {selectedRecord && (
        <div className="maintenance-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedRecord(null);
        }}>
          <section className="maintenance-modal" role="dialog" aria-modal="true" aria-labelledby="maintenance-detail-title">
            <header>
              <div>
                <p className="maintenance-eyebrow">VEHICLE SERVICE HISTORY</p>
                <h2 id="maintenance-detail-title">
                  {vehicleById.get(selectedRecord.vehicle_id)?.registration_number || `Vehicle #${selectedRecord.vehicle_id}`}
                </h2>
              </div>
              <button className="maintenance-icon-button" type="button" onClick={() => setSelectedRecord(null)} aria-label="Close service history">
                <X size={19} />
              </button>
            </header>
            <div className="maintenance-detail-summary">
              <div><span>Category</span><strong>{selectedRecord.maintenance_type}</strong></div>
              <div><span>Scheduled date</span><strong>{formatDate(selectedRecord.service_date)}</strong></div>
              <div><span>Service centre</span><strong>{selectedRecord.service_center || "Not recorded"}</strong></div>
              <div><span>Status</span><strong>{formatStatus(selectedRecord.status)}</strong></div>
              <div><span>Recorded cost</span><strong>{currency(selectedRecord.cost)}</strong></div>
              <div className="maintenance-detail-description"><span>Description</span><p>{selectedRecord.description}</p></div>
            </div>
            <p className="maintenance-note">
              Replacement parts and separate actual expense values are not available in the existing maintenance records.
            </p>
            <h3>Service history</h3>
            {historyError && <p className="maintenance-message error" role="alert">{historyError}</p>}
            {historyLoading ? (
              <p className="maintenance-empty" role="status">Loading vehicle service history…</p>
            ) : selectedHistory.length ? (
              <ol className="maintenance-history-list">
                {selectedHistory.map((record) => (
                  <li key={record.id}>
                    <span className="maintenance-history-marker"><CheckCircle2 size={15} /></span>
                    <div>
                      <strong>{record.maintenance_type} · {formatDate(record.service_date)}</strong>
                      <span>{record.description}</span>
                      <small>{record.service_center || "Service centre not recorded"} · {formatStatus(record.status)} · Cost {currency(record.cost)}</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="maintenance-empty">No service history is available for this vehicle.</p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export default MaintenanceSection;
