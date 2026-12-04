import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Clock3,
  PackageCheck,
  RefreshCcw,
  Route,
  Truck,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "./api";
import "./DispatcherDashboard.css";

const TRIP_STATUS_COLORS = {
  SCHEDULED: "#0891b2",
  IN_PROGRESS: "#0f766e",
  COMPLETED: "#16a34a",
  CANCELLED: "#94a3b8",
};

const SHIPMENT_STATUS_COLORS = {
  CREATED: "ds-shipment-created",
  ASSIGNED: "ds-shipment-assigned",
  IN_TRANSIT: "ds-shipment-transit",
  DELAYED: "ds-shipment-delayed",
  DELIVERED: "ds-shipment-delivered",
  CANCELLED: "ds-shipment-cancelled",
};

function formatStatus(status) {
  return (status || "UNKNOWN").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function statusCounts(countsByStatus) {
  return Object.entries(countsByStatus || {}).map(([status, count], index) => ({
    status,
    label: formatStatus(status),
    count,
    color: TRIP_STATUS_COLORS[status] || ["#6366f1", "#f59e0b", "#db2777"][index % 3],
  }));
}

function requestErrorMessage(error, resource) {
  if (error.response?.status === 401) {
    return "Your session is missing or expired. Sign in again to access dispatch data.";
  }
  if (!error.response) {
    return `Cannot reach the FleetFlow API while loading ${resource}.`;
  }
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : `${resource} could not be loaded.`;
}

function buildDailyTripActivity(dailyCounts) {
  return (dailyCounts || []).map(({ date, count }) => {
    const day = new Date(`${date}T00:00:00`);
    return {
      key: date,
      day: day.toLocaleDateString(undefined, { weekday: "short" }),
      trips: count,
    };
  });
}

function DispatcherDashboard({
  stats,
  vehicles,
  drivers,
  loading: dashboardLoading,
  error: dashboardError,
  onRefresh,
  onNavigate,
}) {
  const [trips, setTrips] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tripError, setTripError] = useState("");
  const [shipmentError, setShipmentError] = useState("");

  const loadDispatchData = useCallback(async () => {
    setLoading(true);
    const token = localStorage.getItem("fleetflow_token");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const [tripResult, shipmentResult] = await Promise.allSettled([
      api.get("/trips", { headers }),
      api.get("/shipments", { headers }),
    ]);

    if (tripResult.status === "fulfilled") {
      setTrips(Array.isArray(tripResult.value.data) ? tripResult.value.data : []);
      setTripError("");
    } else {
      setTrips([]);
      setTripError(requestErrorMessage(tripResult.reason, "trips"));
    }
    if (shipmentResult.status === "fulfilled") {
      setShipments(Array.isArray(shipmentResult.value.data) ? shipmentResult.value.data : []);
      setShipmentError("");
    } else {
      setShipments([]);
      setShipmentError(requestErrorMessage(shipmentResult.reason, "shipments"));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadDispatchData, 0);
    return () => window.clearTimeout(timer);
  }, [loadDispatchData]);

  const tripStatuses = useMemo(
    () => statusCounts(stats?.trip_status_counts),
    [stats]
  );
  const shipmentStatuses = useMemo(
    () => statusCounts(stats?.shipment_status_counts),
    [stats]
  );
  const dailyActivity = useMemo(
    () => buildDailyTripActivity(stats?.daily_trip_creation_counts),
    [stats]
  );
  const shipmentById = useMemo(
    () => new Map(shipments.map((shipment) => [shipment.id, shipment])),
    [shipments]
  );
  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles]
  );
  const driverById = useMemo(
    () => new Map(drivers.map((driver) => [driver.id, driver])),
    [drivers]
  );
  const pendingTrips = stats?.pending_trips;
  const activeTrips = stats?.active_trips;
  const activeShipments = ["ASSIGNED", "IN_TRANSIT", "DELAYED"].reduce(
    (total, status) => total + (stats?.shipment_status_counts?.[status] ?? 0),
    0
  );
  const activityHasData = dailyActivity.some((day) => day.trips > 0);
  const analyticsLoading = dashboardLoading || !stats;

  const refresh = async () => {
    await Promise.all([loadDispatchData(), onRefresh()]);
  };

  return (
    <section className="dispatcher-dashboard" aria-labelledby="ds-dashboard-title">
      <header className="ds-header">
        <div>
          <p className="ds-eyebrow">DISPATCH CONTROL</p>
          <h1 id="ds-dashboard-title">Daily operations</h1>
          <p>Coordinate trips, assignments, and delivery progress across the operation.</p>
        </div>
        <button className="ds-refresh" onClick={refresh} disabled={loading}>
          <RefreshCcw size={16} aria-hidden="true" />
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {(tripError || shipmentError || dashboardError) && (
        <div className="ds-errors" role="alert">
          {dashboardError && <p>{dashboardError}</p>}
          {tripError && <p>{tripError}</p>}
          {shipmentError && <p>{shipmentError}</p>}
        </div>
      )}

      <section className="ds-workload" aria-label="Dispatch workload">
        <div className="ds-workload-intro">
          <span className="ds-workload-icon"><Route size={21} aria-hidden="true" /></span>
          <div>
            <p>Dispatch workload</p>
            <strong>{analyticsLoading ? "…" : dashboardError ? "—" : pendingTrips + activeTrips}</strong>
            <small>Pending and active trips</small>
          </div>
        </div>
        <div className="ds-workload-stat">
          <span>Awaiting start</span>
          <strong>{analyticsLoading || dashboardError ? "—" : pendingTrips ?? "—"}</strong>
        </div>
        <div className="ds-workload-stat">
          <span>In progress</span>
          <strong>{analyticsLoading || dashboardError ? "—" : activeTrips ?? "—"}</strong>
        </div>
        <div className="ds-workload-stat">
          <span>Active deliveries</span>
          <strong>{analyticsLoading || dashboardError ? "—" : activeShipments}</strong>
        </div>
      </section>

      <section className="ds-analytics-grid" aria-label="Dispatch analytics">
        <article className="ds-panel ds-trip-status-panel">
          <div className="ds-panel-title">
            <div><h2>Trip status</h2><p>Current trip distribution</p></div>
            <span className="ds-live-label">From trip records</span>
          </div>
          {analyticsLoading ? (
            <p className="ds-state" role="status">Loading trip status…</p>
          ) : dashboardError ? (
            <p className="ds-state ds-state-error" role="status">Trip status chart is unavailable.</p>
          ) : !stats.total_trips ? (
            <p className="ds-state" role="status">No trips are available to summarize.</p>
          ) : (
            <div className="ds-status-chart">
              <div className="ds-donut-wrap">
                <ResponsiveContainer width="100%" height={218}>
                  <PieChart>
                    <Pie
                      data={tripStatuses}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={59}
                      outerRadius={87}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {tripStatuses.map((entry) => (
                        <Cell key={entry.status} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value, name) => [`${value} trips`, name]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="ds-donut-total"><strong>{stats.total_trips}</strong><span>trips</span></div>
              </div>
              <ul className="ds-status-legend">
                {tripStatuses.map((entry) => (
                  <li key={entry.status}>
                    <i style={{ backgroundColor: entry.color }} />
                    <span>{entry.label}</span>
                    <strong>{entry.count}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>

        <article className="ds-panel ds-activity-panel">
          <div className="ds-panel-title">
            <div><h2>Daily trip activity</h2><p>Trips created over the last seven calendar days</p></div>
            <span className="ds-activity-icon"><Clock3 size={17} aria-hidden="true" /></span>
          </div>
          {analyticsLoading ? (
            <p className="ds-state" role="status">Loading trip activity…</p>
          ) : dashboardError ? (
            <p className="ds-state ds-state-error" role="status">Trip activity is unavailable.</p>
          ) : !activityHasData ? (
            <p className="ds-state" role="status">No trips were created during the last seven days.</p>
          ) : (
            <div className="ds-activity-chart" role="img" aria-label="Daily trip creation over the last seven days">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyActivity} margin={{ top: 14, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dispatchTripArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0f9b8e" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#0f9b8e" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e4eff0" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: "#55727a", fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#55727a", fontSize: 11 }} />
                  <Tooltip formatter={(value) => [`${value} trips`, "Created"]} />
                  <Area
                    type="monotone"
                    dataKey="trips"
                    stroke="#0f766e"
                    strokeWidth={3}
                    fill="url(#dispatchTripArea)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </section>

      <section className="ds-shipment-panel ds-panel">
        <div className="ds-panel-title">
          <div><h2>Shipment and delivery status</h2><p>Current shipment pipeline</p></div>
          <button className="ds-text-action" onClick={() => onNavigate("shipments")}>
            Open shipments <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
        {analyticsLoading ? (
          <p className="ds-state compact" role="status">Loading shipment data…</p>
        ) : dashboardError ? (
          <p className="ds-state ds-state-error compact" role="status">Shipment status is unavailable.</p>
        ) : !stats?.total_shipments ? (
          <p className="ds-state compact" role="status">No shipments are currently available.</p>
        ) : (
          <>
            <div className="ds-shipment-summary">
              {shipmentStatuses.map((entry) => (
                <span className={`ds-shipment-chip ${SHIPMENT_STATUS_COLORS[entry.status] || ""}`} key={entry.status}>
                  {entry.label}<strong>{entry.count}</strong>
                </span>
              ))}
            </div>
            {loading ? (
              <p className="ds-state compact" role="status">Loading latest shipment records…</p>
            ) : shipmentError ? (
              <p className="ds-state ds-state-error compact" role="status">Shipment totals are available, but the latest shipment records could not be loaded.</p>
            ) : shipments.length === 0 ? (
              <p className="ds-state compact" role="status">No recent shipment records are available to preview.</p>
            ) : (
              <div className="ds-table-scroll">
                <table className="ds-table">
                  <thead><tr><th>Tracking</th><th>Delivery</th><th>Status</th><th>ETA</th></tr></thead>
                  <tbody>
                    {shipments.slice(0, 5).map((shipment) => (
                      <tr key={shipment.id}>
                        <td><strong>{shipment.tracking_number}</strong></td>
                        <td>{shipment.delivery_location}</td>
                        <td><span className={`ds-status-pill ${SHIPMENT_STATUS_COLORS[shipment.status] || ""}`}>{formatStatus(shipment.status)}</span></td>
                        <td>{formatDate(shipment.estimated_arrival)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <section className="ds-trip-panel ds-panel">
        <div className="ds-panel-title">
          <div><h2>Trip dispatch board</h2><p>Route, assignment, and arrival details</p></div>
          <button className="ds-text-action" onClick={() => onNavigate("trips")}>
            Manage trips <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
        {loading ? (
          <p className="ds-state compact" role="status">Loading trip assignments…</p>
        ) : tripError ? (
          <p className="ds-state ds-state-error compact" role="status">Trip assignments are unavailable.</p>
        ) : trips.length === 0 ? (
          <p className="ds-state compact" role="status">No trips are scheduled.</p>
        ) : (
          <div className="ds-table-scroll">
            <table className="ds-table">
              <thead>
                <tr><th>Trip</th><th>Shipment</th><th>Vehicle / Driver</th><th>Status</th><th>Scheduled</th><th>ETA</th></tr>
              </thead>
              <tbody>
                {trips.slice(0, 8).map((trip) => {
                  const shipment = shipmentById.get(trip.shipment_id);
                  const vehicle = vehicleById.get(trip.vehicle_id);
                  const driver = driverById.get(trip.driver_id);
                  return (
                    <tr key={trip.id}>
                      <td><strong>#{trip.id}</strong></td>
                      <td>{shipment?.tracking_number || (trip.shipment_id ? `Shipment #${trip.shipment_id}` : "—")}</td>
                      <td>
                        <span className="ds-assignment">
                          <span>{vehicle?.registration_number || `Vehicle #${trip.vehicle_id}`}</span>
                          <small>{driver?.full_name || `Driver #${trip.driver_id}`}</small>
                        </span>
                      </td>
                      <td><span className={`ds-status-pill ds-trip-${(trip.status || "").toLowerCase()}`}>{formatStatus(trip.status)}</span></td>
                      <td>{formatDate(trip.scheduled_at)}</td>
                      <td>{formatDate(trip.estimated_arrival)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <nav className="ds-quick-nav" aria-label="Dispatcher operations">
        <button onClick={() => onNavigate("trips")}><Route size={17} aria-hidden="true" /><span>Trips & Routes</span><ArrowRight size={14} aria-hidden="true" /></button>
        <button onClick={() => onNavigate("shipments")}><PackageCheck size={17} aria-hidden="true" /><span>Shipments</span><ArrowRight size={14} aria-hidden="true" /></button>
        <button onClick={() => onNavigate("vehicles")}><Truck size={17} aria-hidden="true" /><span>Vehicle availability</span><ArrowRight size={14} aria-hidden="true" /></button>
      </nav>
    </section>
  );
}

export default DispatcherDashboard;
