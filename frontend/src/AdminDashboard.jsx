import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ClipboardCheck,
  Fuel,
  PackageCheck,
  RefreshCcw,
  Route,
  Truck,
  Users,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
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
import "./AdminDashboard.css";

function authHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function getRequestError(error, fallback) {
  if (error.response?.status === 401) {
    return "Your session is missing or expired. Sign in again.";
  }
  if (!error.response) {
    return "Cannot reach the FleetFlow API. Check that the backend is running.";
  }
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : fallback;
}

function formatStatus(status) {
  return status.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function AdminDashboard({
  stats,
  vehicles,
  drivers,
  loading,
  error,
  onRefresh,
  onNavigate,
}) {
  const [trips, setTrips] = useState([]);
  const [maintenance, setMaintenance] = useState(null);
  const [fuelSummary, setFuelSummary] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsError, setDetailsError] = useState("");

  const loadDetails = useCallback(async () => {
    setDetailsLoading(true);
    setDetailsError("");
    const results = await Promise.allSettled([
      api.get("/trips", { headers: authHeaders() }),
      api.get("/maintenance/alerts", { headers: authHeaders() }),
      api.get("/fuel/summary", { headers: authHeaders() }),
    ]);
    const failures = [];
    if (results[0].status === "fulfilled") {
      setTrips(Array.isArray(results[0].value.data) ? results[0].value.data : []);
    } else {
      failures.push(getRequestError(results[0].reason, "Trip activity could not be loaded."));
    }
    if (results[1].status === "fulfilled") {
      setMaintenance(results[1].value.data);
    } else {
      failures.push(getRequestError(results[1].reason, "Maintenance alerts could not be loaded."));
    }
    if (results[2].status === "fulfilled") {
      setFuelSummary(results[2].value.data);
    } else {
      failures.push(getRequestError(results[2].reason, "Fuel summary could not be loaded."));
    }
    setDetailsError([...new Set(failures)].join(" "));
    setDetailsLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadDetails, 0);
    return () => window.clearTimeout(timer);
  }, [loadDetails]);

  const vehicleStatuses = useMemo(
    () => Object.entries(stats?.vehicle_status_counts ?? {}).map(([status, count]) => ({
      status,
      label: formatStatus(status),
      count,
      color: {
        ACTIVE: "#2563eb",
        AVAILABLE: "#16a34a",
        IDLE: "#64748b",
        IN_USE: "#7c3aed",
        MAINTENANCE: "#d97706",
        UNDER_MAINTENANCE: "#ea580c",
      }[status] || "#0891b2",
    })),
    [stats]
  );
  const dailyTrips = useMemo(
    () => (stats?.daily_trip_counts ?? []).map((day) => ({
      ...day,
      label: new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, {
        weekday: "short",
      }),
    })),
    [stats]
  );
  const recentTrips = useMemo(
    () => [...trips]
      .sort((first, second) => Date.parse(second.scheduled_at) - Date.parse(first.scheduled_at))
      .slice(0, 6),
    [trips]
  );
  const activeDrivers = drivers.filter((driver) => driver.is_available).length;
  const pendingMaintenance = (maintenance?.overdue_count ?? 0) + (maintenance?.upcoming_count ?? 0);
  const refresh = () => {
    onRefresh();
    loadDetails();
  };
  const isLoading = loading || detailsLoading;

  return (
    <section className="admin-dashboard" aria-labelledby="admin-dashboard-title">
      <header className="admin-dashboard-header">
        <div>
          <p className="admin-eyebrow">ADMINISTRATOR WORKSPACE</p>
          <h1 id="admin-dashboard-title">Operations overview</h1>
          <p>Live fleet activity, account approvals, maintenance, and fuel records.</p>
        </div>
        <button className="admin-refresh-button" onClick={refresh} disabled={isLoading}>
          <RefreshCcw size={16} aria-hidden="true" />
          {isLoading ? "Refreshing…" : "Refresh data"}
        </button>
      </header>

      {error && <p className="admin-message admin-error" role="alert">{error}</p>}
      {detailsError && <p className="admin-message admin-error" role="alert">{detailsError}</p>}

      {isLoading ? (
        <p className="admin-message" role="status">Loading live operations data…</p>
      ) : (
        <>
          <section className="admin-kpi-grid" aria-label="FleetFlow operational indicators">
            <article className="admin-kpi"><Truck /><span>Total vehicles</span><strong>{stats?.total_vehicles ?? vehicles.length}</strong><small>{stats?.active_vehicles ?? 0} active · {stats?.idle_vehicles ?? 0} idle</small></article>
            <article className="admin-kpi"><Route /><span>Trips in progress</span><strong>{stats?.active_trips ?? 0}</strong><small>{stats?.pending_trips ?? 0} scheduled trips</small></article>
            <article className="admin-kpi"><PackageCheck /><span>Total shipments</span><strong>{stats?.total_shipments ?? 0}</strong><small>{stats?.shipment_status_counts?.IN_TRANSIT ?? 0} in transit</small></article>
            <article className="admin-kpi"><Users /><span>Available drivers</span><strong>{activeDrivers}</strong><small>{drivers.length} driver profiles</small></article>
            <article className="admin-kpi"><ClipboardCheck /><span>Approval requests</span><strong>{stats?.pending_account_approvals ?? 0}</strong><small>Accounts waiting for review</small></article>
            <article className="admin-kpi"><Wrench /><span>Maintenance attention</span><strong>{pendingMaintenance}</strong><small>{maintenance?.overdue_count ?? 0} overdue · {maintenance?.upcoming_count ?? 0} due soon</small></article>
            <article className="admin-kpi"><Fuel /><span>Recorded fuel cost</span><strong>{fuelSummary ? Number(fuelSummary.total_cost).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</strong><small>{fuelSummary?.log_count ?? 0} refueling records · currency as recorded</small></article>
          </section>

          <section className="admin-chart-grid" aria-label="Fleet and trip analytics">
            <article className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Vehicle status</h2><p>Counts from registered vehicle records</p></div></div>
              {vehicleStatuses.length === 0 ? (
                <p className="admin-empty">No vehicle status data is available.</p>
              ) : (
                <div className="admin-donut-layout">
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={vehicleStatuses} dataKey="count" nameKey="label" innerRadius={58} outerRadius={86} paddingAngle={2}>
                        {vehicleStatuses.map((entry) => <Cell key={entry.status} fill={entry.color} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <ul className="admin-legend">
                    {vehicleStatuses.map((entry) => <li key={entry.status}><i style={{ background: entry.color }} />{entry.label}<strong>{entry.count}</strong></li>)}
                  </ul>
                </div>
              )}
            </article>
            <article className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Daily trip activity</h2><p>Trips scheduled over the last seven days</p></div></div>
              {dailyTrips.length === 0 || dailyTrips.every((day) => day.count === 0) ? (
                <p className="admin-empty">No scheduled trips were recorded in the last seven days.</p>
              ) : (
                <ResponsiveContainer width="100%" height={230}>
                  <BarChart data={dailyTrips} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Bar dataKey="count" name="Scheduled trips" fill="#2563eb" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </article>
          </section>

          <section className="admin-lower-grid">
            <article className="admin-panel">
              <div className="admin-panel-heading">
                <div><h2>Recent trips</h2><p>Latest scheduled operational activity</p></div>
                <button className="admin-link" onClick={() => onNavigate("trips")}>Open trips <ArrowRight size={15} /></button>
              </div>
              {recentTrips.length === 0 ? (
                <p className="admin-empty">No trips are available yet.</p>
              ) : (
                <div className="admin-table-scroll">
                  <table>
                    <thead><tr><th>TRIP</th><th>DRIVER</th><th>VEHICLE</th><th>SCHEDULED</th><th>STATUS</th></tr></thead>
                    <tbody>
                      {recentTrips.map((trip) => (
                        <tr key={trip.id}>
                          <td>#{trip.id}</td>
                          <td>{drivers.find((driver) => driver.id === trip.driver_id)?.full_name ?? `Driver #${trip.driver_id}`}</td>
                          <td>{vehicles.find((vehicle) => vehicle.id === trip.vehicle_id)?.registration_number ?? `Vehicle #${trip.vehicle_id}`}</td>
                          <td>{trip.scheduled_at ? new Date(trip.scheduled_at).toLocaleString() : "—"}</td>
                          <td><span className={`admin-status status-${trip.status?.toLowerCase()}`}>{formatStatus(trip.status || "unknown")}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
            <article className="admin-panel admin-shortcuts">
              <div className="admin-panel-heading"><div><h2>Administration</h2><p>Manage operational records</p></div></div>
              <button onClick={() => onNavigate("users")}><Users size={17} /><span><strong>Account approvals</strong><small>Review registered access requests</small></span><ArrowRight size={15} /></button>
              <button onClick={() => onNavigate("maintenance")}><Wrench size={17} /><span><strong>Maintenance</strong><small>Schedule and update service records</small></span><ArrowRight size={15} /></button>
              <button onClick={() => onNavigate("fuel")}><Fuel size={17} /><span><strong>Fuel records</strong><small>Log refueling and review cost totals</small></span><ArrowRight size={15} /></button>
              <button onClick={() => onNavigate("shipments")}><PackageCheck size={17} /><span><strong>Shipments</strong><small>Track delivery status and assignments</small></span><ArrowRight size={15} /></button>
            </article>
          </section>
        </>
      )}
    </section>
  );
}

export default AdminDashboard;
