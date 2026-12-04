import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  MapPin,
  PackageCheck,
  Route,
  Truck,
  Wrench,
} from "lucide-react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import api from "./api";
import "./DriverDashboard.css";

const TRIP_STATUS_COLORS = {
  SCHEDULED: "#65a30d",
  IN_PROGRESS: "#15803d",
  COMPLETED: "#86a744",
  CANCELLED: "#94a3b8",
};

function formatStatus(status) {
  return (status || "UNKNOWN").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
}

function apiErrorMessage(error, resource) {
  if (error.response?.status === 401) {
    return `Your session expired. Sign in again to view ${resource}.`;
  }
  if (!error.response) {
    return "Cannot reach the FleetFlow API. Check that the backend is running.";
  }
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : `${resource} could not be loaded.`;
}

function tripRouteLink(trip) {
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(`${trip.origin_latitude},${trip.origin_longitude};${trip.destination_latitude},${trip.destination_longitude}`)}`;
}

function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function DriverDashboard({ stats, vehicles, onNavigate }) {
  const [trips, setTrips] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [attendance, setAttendance] = useState({ status: null, events: [] });
  const [loading, setLoading] = useState(true);
  const [savingTripId, setSavingTripId] = useState(null);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMyWork = useCallback(async () => {
    setLoading(true);
    const token = localStorage.getItem("fleetflow_token");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const requests = await Promise.allSettled([
      api.get("/trips", { headers }),
      api.get("/shipments", { headers }),
      api.get("/maintenance/my-vehicle", { headers }),
      api.get("/drivers/me/attendance", { headers }),
    ]);
    const failures = [];
    const assignList = (index, setter, resource) => {
      const request = requests[index];
      if (request.status === "fulfilled") {
        setter(Array.isArray(request.value.data) ? request.value.data : []);
      } else {
        setter([]);
        failures.push(apiErrorMessage(request.reason, resource));
      }
    };

    assignList(0, setTrips, "your trips");
    assignList(1, setShipments, "your shipments");
    assignList(2, setMaintenance, "your vehicle maintenance");
    if (requests[3].status === "fulfilled") {
      setAttendance(requests[3].value.data);
    } else {
      setAttendance({ status: null, events: [] });
      failures.push(apiErrorMessage(requests[3].reason, "your attendance"));
    }
    setError([...new Set(failures)].join(" "));
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadMyWork, 0);
    return () => window.clearTimeout(timer);
  }, [loadMyWork]);

  const shipmentById = useMemo(
    () => new Map(shipments.map((shipment) => [shipment.id, shipment])),
    [shipments]
  );
  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles]
  );
  const tripStatuses = useMemo(() => (
    Object.entries(stats?.trip_status_counts || {}).map(([status, count]) => ({
      status,
      label: formatStatus(status),
      count,
      color: TRIP_STATUS_COLORS[status] || "#64748b",
    }))
  ), [stats]);
  const todayKey = localDateKey(new Date());
  const todaysTrips = trips.filter((trip) => localDateKey(trip.scheduled_at) === todayKey);
  const otherTrips = trips.filter((trip) => localDateKey(trip.scheduled_at) !== todayKey);
  const activeTrip = trips.find((trip) => trip.status === "IN_PROGRESS");
  const assignedVehicle = activeTrip
    ? vehicleById.get(activeTrip.vehicle_id)
    : vehicles[0];

  const updateTripStatus = async (trip, status) => {
    setSavingTripId(trip.id);
    setError("");
    setNotice("");
    try {
      const token = localStorage.getItem("fleetflow_token");
      await api.patch(
        `/trips/${trip.id}/status`,
        { status },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      setNotice(status === "IN_PROGRESS" ? "Trip started." : "Trip marked complete.");
      await loadMyWork();
    } catch (requestError) {
      setError(apiErrorMessage(requestError, "your trip"));
    } finally {
      setSavingTripId(null);
    }
  };

  const updateAttendance = async (status) => {
    setSavingAttendance(true);
    setError("");
    setNotice("");
    try {
      const token = localStorage.getItem("fleetflow_token");
      const { data } = await api.post(
        "/drivers/me/attendance",
        { status },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      setAttendance(data);
      setNotice(status === "CHECKED_IN" ? "Attendance check-in recorded." : "Attendance check-out recorded.");
    } catch (requestError) {
      setError(apiErrorMessage(requestError, "your attendance"));
    } finally {
      setSavingAttendance(false);
    }
  };

  return (
    <section className="driver-dashboard" aria-labelledby="driver-dashboard-title">
      <header className="driver-header">
        <div>
          <p className="driver-eyebrow">MY DRIVER WORKSPACE</p>
          <h1 id="driver-dashboard-title">My dashboard</h1>
          <p>Your trips, attendance, assigned vehicle, deliveries, and performance.</p>
        </div>
        <button className="driver-refresh" onClick={loadMyWork} disabled={loading}>
          <Clock3 size={17} aria-hidden="true" />
          {loading ? "Loading…" : "Refresh"}
        </button>
      </header>

      {error && <p className="driver-message driver-message-error" role="alert">{error}</p>}
      {notice && <p className="driver-message driver-message-success" role="status">{notice}</p>}

      {loading ? (
        <p className="driver-state" role="status">Loading your assigned work…</p>
      ) : (
        <>
          <section className="driver-today-strip" aria-label="Your current work summary">
            <div className="driver-summary-main">
              <span className="driver-summary-icon"><Route size={20} aria-hidden="true" /></span>
              <span><small>Today's trips</small><strong>{stats?.today_trip_count ?? "—"}</strong></span>
            </div>
            <div className="driver-summary-item">
              <small>In progress</small>
              <strong>{stats?.active_trips ?? "—"}</strong>
            </div>
            <div className="driver-summary-item">
              <small>Completed trips</small>
              <strong>{stats?.completed_trips ?? "—"}</strong>
            </div>
            <div className="driver-summary-vehicle">
              <small>Assigned vehicle</small>
              <strong>{assignedVehicle?.registration_number || "None"}</strong>
            </div>
          </section>

          <section className="driver-performance" aria-label="Driver performance from recorded trips">
            <article><span>Completed trips</span><strong>{stats?.completed_trips ?? "—"}</strong></article>
            <article><span>Successful deliveries</span><strong>{stats?.successful_deliveries ?? "—"}</strong></article>
            <article><span>Delayed trips</span><strong>{stats?.delayed_trips ?? "—"}</strong></article>
            <article>
              <span>On-time vs saved ETA</span>
              <strong>{stats?.on_time_delivery_percentage == null ? "—" : `${stats.on_time_delivery_percentage}%`}</strong>
              <small>{stats?.on_time_delivery_sample_size ? `${stats.on_time_delivery_sample_size} completed deliveries with recorded ETA` : "No comparable completed deliveries yet"}</small>
            </article>
          </section>

          <div className="driver-content-grid">
            <section className="driver-trip-list" aria-labelledby="driver-trip-list-title">
              <section className="driver-dashboard-panel" aria-labelledby="driver-vehicle-title">
                <div className="driver-section-heading">
                  <div><h2 id="driver-vehicle-title">Assigned vehicle</h2><p>Vehicle currently linked to your driver profile</p></div>
                  <Truck size={18} aria-hidden="true" />
                </div>
                {assignedVehicle ? (
                  <div className="driver-vehicle-details">
                    <div><span>Registration</span><strong>{assignedVehicle.registration_number}</strong></div>
                    <div><span>Vehicle type</span><strong>{assignedVehicle.vehicle_type}</strong></div>
                    <div><span>Vehicle status</span><strong>{formatStatus(assignedVehicle.status)}</strong></div>
                  </div>
                ) : (
                  <p className="driver-no-shipments" role="status">No vehicle is assigned to your driver profile.</p>
                )}
              </section>

              <section className="driver-dashboard-panel" aria-labelledby="driver-today-title">
                <div className="driver-section-heading">
                  <div><h2 id="driver-today-title">Today's trips</h2><p>Trips scheduled for your local calendar day</p></div>
                </div>
                {todaysTrips.length === 0 ? (
                  <p className="driver-no-shipments" role="status">No trips are scheduled for today.</p>
                ) : todaysTrips.map((trip) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    shipment={shipmentById.get(trip.shipment_id)}
                    vehicle={vehicleById.get(trip.vehicle_id)}
                    saving={savingTripId === trip.id}
                    onUpdateStatus={updateTripStatus}
                  />
                ))}
              </section>

              <section className="driver-dashboard-panel" aria-labelledby="driver-history-title">
                <div className="driver-section-heading">
                  <div><h2 id="driver-history-title">Trip history</h2><p>Your other assigned trips</p></div>
                </div>
                {otherTrips.length === 0 ? (
                  <p className="driver-no-shipments" role="status">No other trips in your history.</p>
                ) : otherTrips.map((trip) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    shipment={shipmentById.get(trip.shipment_id)}
                    vehicle={vehicleById.get(trip.vehicle_id)}
                    saving={savingTripId === trip.id}
                    onUpdateStatus={updateTripStatus}
                  />
                ))}
              </section>

              <section className="driver-dashboard-panel" aria-labelledby="driver-maintenance-title">
                <div className="driver-section-heading">
                  <div><h2 id="driver-maintenance-title">My vehicle maintenance</h2><p>Records for your assigned vehicle only</p></div>
                  <Wrench size={18} aria-hidden="true" />
                </div>
                {maintenance.length === 0 ? (
                  <p className="driver-no-shipments" role="status">
                    {assignedVehicle ? "No maintenance records are available for your assigned vehicle." : "Maintenance is unavailable until a vehicle is assigned."}
                  </p>
                ) : (
                  <ul className="driver-maintenance-list">
                    {maintenance.map((record) => (
                      <li key={record.id}>
                        <span><strong>{record.maintenance_type}</strong><small>{record.description}</small><small>Due {record.due_date} · {assignedVehicle?.registration_number || `Vehicle #${record.vehicle_id}`}</small></span>
                        <span className="driver-maintenance-status">{formatStatus(record.status)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </section>

            <aside className="driver-side-column">
              {stats?.total_trips >= 2 && (
                <section className="driver-chart-panel" aria-labelledby="driver-chart-title">
                  <div className="driver-section-heading">
                    <div><h2 id="driver-chart-title">My trip status</h2><p>Your assigned trips only</p></div>
                  </div>
                  <div className="driver-chart">
                    <div className="driver-donut-total"><strong>{stats.total_trips}</strong><span>trips</span></div>
                    <ResponsiveContainer width="100%" height={206}>
                      <PieChart>
                        <Pie
                          data={tripStatuses}
                          dataKey="count"
                          nameKey="label"
                          innerRadius={57}
                          outerRadius={82}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {tripStatuses.map((entry) => <Cell key={entry.status} fill={entry.color} />)}
                        </Pie>
                        <Tooltip formatter={(value, name) => [`${value} trips`, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="driver-chart-legend">
                    {tripStatuses.map((entry) => (
                      <li key={entry.status}>
                        <i style={{ backgroundColor: entry.color }} />
                        <span>{entry.label}</span>
                        <strong>{entry.count}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="driver-dashboard-panel" aria-labelledby="driver-attendance-title">
                <div className="driver-section-heading">
                  <div><h2 id="driver-attendance-title">Attendance</h2><p>Check-in and check-out events for today</p></div>
                  <CheckCircle2 size={18} aria-hidden="true" />
                </div>
                <p className="driver-attendance-state">
                  {attendance.status === "CHECKED_IN"
                    ? "Checked in"
                    : attendance.status === "CHECKED_OUT"
                      ? "Checked out"
                      : "Not checked in"}
                </p>
                <div className="driver-attendance-actions">
                  <button
                    className="driver-primary-action"
                    onClick={() => updateAttendance("CHECKED_IN")}
                    disabled={savingAttendance || attendance.status === "CHECKED_IN"}
                  >
                    {savingAttendance ? "Saving…" : "Check in"}
                  </button>
                  <button
                    className="driver-secondary-action"
                    onClick={() => updateAttendance("CHECKED_OUT")}
                    disabled={savingAttendance || attendance.status !== "CHECKED_IN"}
                  >
                    Check out
                  </button>
                </div>
                <h3 className="driver-history-heading">Recent attendance</h3>
                {attendance.events?.length ? (
                  <ul className="driver-attendance-list">
                    {attendance.events.map((event) => (
                      <li key={event.id}>
                        <strong>{formatStatus(event.status)}</strong>
                        <span>{formatDate(event.attendance_date)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="driver-no-shipments" role="status">No attendance events recorded yet.</p>
                )}
              </section>

              <section className="driver-shipment-panel">
                <div className="driver-section-heading">
                  <div><h2>My shipments</h2><p>Deliveries assigned to you</p></div>
                  <PackageCheck size={18} aria-hidden="true" />
                </div>
                {shipments.length === 0 ? (
                  <p className="driver-no-shipments" role="status">No shipments are currently assigned to you.</p>
                ) : (
                  <ul className="driver-shipment-list">
                    {shipments.map((shipment) => (
                      <li key={shipment.id}>
                        <span><strong>{shipment.tracking_number}</strong><small>{shipment.delivery_location}</small></span>
                        <span className={`driver-shipment-status driver-shipment-${(shipment.status || "").toLowerCase()}`}>{formatStatus(shipment.status)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <button className="driver-gps-link" onClick={() => onNavigate("trips")}>
                <MapPin size={17} aria-hidden="true" />
                <span><strong>Trips, routes & GPS</strong><small>Open the existing route and location tools</small></span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}

function TripCard({ trip, shipment, vehicle, saving, onUpdateStatus }) {
  const canStart = trip.status === "SCHEDULED";
  const canComplete = trip.status === "IN_PROGRESS";
  return (
    <article className={`driver-trip-card ${canComplete ? "driver-trip-active" : ""}`}>
      <div className="driver-trip-card-header">
        <span className="driver-trip-icon"><Route size={19} aria-hidden="true" /></span>
        <div><h3>Trip #{trip.id}</h3><p>{formatStatus(trip.status)}</p></div>
        <span className={`driver-status-badge driver-status-${(trip.status || "").toLowerCase()}`}>{formatStatus(trip.status)}</span>
      </div>
      <div className="driver-trip-details">
        <div className="driver-detail-item"><span>Pickup</span><strong>{shipment?.pickup_location || `${trip.origin_latitude.toFixed(4)}, ${trip.origin_longitude.toFixed(4)}`}</strong></div>
        <div className="driver-detail-item"><span>Destination</span><strong>{shipment?.delivery_location || `${trip.destination_latitude.toFixed(4)}, ${trip.destination_longitude.toFixed(4)}`}</strong></div>
        <div className="driver-detail-item"><span>Scheduled</span><strong>{formatDate(trip.scheduled_at)}</strong></div>
        <div className="driver-detail-item"><span>Shipment</span><strong>{shipment?.tracking_number || (trip.shipment_id ? `Shipment #${trip.shipment_id}` : "No linked shipment")}</strong></div>
        <div className="driver-detail-item"><span>Vehicle</span><strong>{vehicle?.registration_number || `Vehicle #${trip.vehicle_id}`}</strong></div>
        <div className="driver-detail-item"><span>Estimated arrival</span><strong>{formatDate(trip.estimated_arrival)}</strong></div>
        <div className="driver-detail-item"><span>Route estimate</span><strong>{trip.distance_meters == null ? "Unavailable" : `${(trip.distance_meters / 1000).toFixed(1)} km`}{trip.duration_seconds == null ? "" : ` · ${Math.round(trip.duration_seconds / 60)} min`}</strong></div>
      </div>
      {shipment?.delivery_notes && <p className="driver-delivery-notes"><strong>Delivery instructions:</strong> {shipment.delivery_notes}</p>}
      <div className="driver-trip-actions">
        <a className="driver-route-link" href={tripRouteLink(trip)} target="_blank" rel="noreferrer">
          <MapPin size={15} aria-hidden="true" /> Open route
        </a>
        {canStart && (
          <button className="driver-primary-action" onClick={() => onUpdateStatus(trip, "IN_PROGRESS")} disabled={saving}>
            <Route size={15} aria-hidden="true" />{saving ? "Starting…" : "Start trip"}
          </button>
        )}
        {canComplete && (
          <button className="driver-primary-action" onClick={() => onUpdateStatus(trip, "COMPLETED")} disabled={saving}>
            <CheckCircle2 size={16} aria-hidden="true" />{saving ? "Completing…" : "Complete trip"}
          </button>
        )}
      </div>
    </article>
  );
}

export default DriverDashboard;
