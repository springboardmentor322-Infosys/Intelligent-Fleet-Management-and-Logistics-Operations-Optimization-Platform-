import { useMemo } from "react";
import {
  ArrowRight,
  CircleAlert,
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
import "./FleetManagerDashboard.css";

const STATUS_COLORS = {
  ACTIVE: "#2563eb",
  AVAILABLE: "#16a34a",
  IDLE: "#64748b",
  IN_USE: "#7c3aed",
  MAINTENANCE: "#d97706",
  UNDER_MAINTENANCE: "#ea580c",
  INACTIVE: "#94a3b8",
};

function formatStatus(status) {
  return status.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function KpiCard({ icon: Icon, label, value, detail, tone = "blue" }) {
  return (
    <article className={`fm-kpi-card fm-kpi-${tone}`}>
      <span className="fm-kpi-icon"><Icon size={19} aria-hidden="true" /></span>
      <p>{label}</p>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function QuickLink({ icon: Icon, title, detail, onClick }) {
  return (
    <button className="fm-quick-link" onClick={onClick}>
      <span className="fm-quick-icon"><Icon size={18} aria-hidden="true" /></span>
      <span className="fm-quick-copy"><strong>{title}</strong><small>{detail}</small></span>
      <ArrowRight size={16} aria-hidden="true" />
    </button>
  );
}

function FleetManagerDashboard({
  stats,
  vehicles,
  drivers,
  loading,
  error,
  onRefresh,
  onNavigate,
}) {
  const vehicleStatuses = useMemo(() => {
    return Object.entries(stats?.vehicle_status_counts || {}).map(([status, count], index) => ({
      status,
      label: formatStatus(status),
      count,
      color: STATUS_COLORS[status] || ["#0891b2", "#be123c", "#65a30d"][index % 3],
    }));
  }, [stats]);

  const tripPerformance = useMemo(
    () => [...(stats?.recent_trip_performance ?? [])]
      .reverse()
      .map((trip) => ({
        trip: `Trip #${trip.trip_id}`,
        actual: trip.actual_duration_seconds / 60,
        estimate: trip.estimated_duration_seconds / 60,
      })),
    [stats]
  );

  const maintenanceVehicles = useMemo(
    () => vehicles.filter((vehicle) =>
      ["MAINTENANCE", "UNDER_MAINTENANCE"].includes(vehicle.status)
    ),
    [vehicles]
  );
  const activeTrips = stats?.active_trips ?? null;
  const utilization = stats && stats.total_vehicles
    ? Math.round((stats.active_trip_vehicle_count / stats.total_vehicles) * 100)
    : null;
  const isLoading = loading;

  const refresh = () => {
    onRefresh();
  };

  return (
    <section className="fleet-manager-dashboard" aria-labelledby="fm-dashboard-title">
      <header className="fm-dashboard-header">
        <div>
          <p className="fm-eyebrow">FLEET MANAGER WORKSPACE</p>
          <h1 id="fm-dashboard-title">Fleet operations</h1>
          <p>Fleet availability, driver readiness, and completed-trip performance.</p>
        </div>
        <button className="fm-refresh-button" onClick={refresh} disabled={isLoading}>
          <RefreshCcw size={16} aria-hidden="true" />
          {isLoading ? "Refreshing…" : "Refresh data"}
        </button>
      </header>

      {error && <p className="fm-message fm-error" role="alert">{error}</p>}

      {isLoading ? (
        <p className="fm-message" role="status">Loading fleet and trip data…</p>
      ) : (
        <>
          <section className="fm-kpi-grid" aria-label="Fleet key performance indicators">
            <KpiCard
              icon={Truck}
              label="Total vehicles"
              value={stats?.total_vehicles ?? "—"}
              detail="Vehicles in the fleet"
            />
            <KpiCard
              icon={Wrench}
              label="In maintenance"
              value={stats?.maintenance_vehicles ?? "—"}
              detail="Require service attention"
              tone={stats?.maintenance_vehicles ? "amber" : "blue"}
            />
            <KpiCard
              icon={Users}
              label="Available drivers"
              value={stats?.available_drivers ?? "—"}
              detail={`${stats?.total_drivers ?? "—"} driver profiles`}
              tone="green"
            />
            <KpiCard
              icon={Route}
              label="Active trips"
              value={activeTrips ?? "—"}
              detail={utilization == null ? "Fleet utilization unavailable" : `${utilization}% of vehicles on active trips`}
              tone="purple"
            />
          </section>

          <section className="fm-chart-grid" aria-label="Fleet analytics">
            <article className="fm-panel">
              <div className="fm-panel-heading">
                <div>
                  <h2>Vehicle status</h2>
                  <p>Current status from registered vehicle records</p>
                </div>
              </div>
              {!stats ? (
                <p className="fm-empty fm-empty-error" role="status">Vehicle status is unavailable until dashboard statistics load.</p>
              ) : !stats.total_vehicles ? (
                <p className="fm-empty" role="status">No vehicle data is available for this fleet.</p>
              ) : (
                <div className="fm-status-chart">
                  <div className="fm-donut-wrap">
                    <ResponsiveContainer width="100%" height={230}>
                      <PieChart>
                        <Pie
                          data={vehicleStatuses}
                          dataKey="count"
                          nameKey="label"
                          innerRadius={65}
                          outerRadius={92}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {vehicleStatuses.map((entry) => (
                            <Cell key={entry.status} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value, name) => [`${value} vehicles`, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="fm-donut-total" aria-label={`${stats.total_vehicles} total vehicles`}>
                      <strong>{stats.total_vehicles}</strong>
                      <span>vehicles</span>
                    </div>
                  </div>
                  <ul className="fm-status-legend">
                    {vehicleStatuses.map((entry) => (
                      <li key={entry.status}>
                        <span className="fm-status-dot" style={{ backgroundColor: entry.color }} />
                        <span>{entry.label}</span>
                        <strong>{entry.count}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>

            <article className="fm-panel fm-performance-panel">
              <div className="fm-panel-heading">
                <div>
                  <h2>Trip performance</h2>
                  <p>Actual elapsed time compared with route estimate for completed trips</p>
                </div>
                <span className="fm-chart-unit">Minutes</span>
              </div>
              {tripPerformance.length === 0 ? (
                <p className="fm-empty" role="status">
                  No completed trips have both recorded start and completion times and a route estimate yet.
                </p>
              ) : (
                <>
                  <div className="fm-performance-chart" role="img" aria-label="Actual trip duration compared with route-provider estimates">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={tripPerformance} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                        <CartesianGrid stroke="#e8eef6" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="trip" tick={{ fill: "#5c6d85", fontSize: 11 }} />
                        <YAxis tick={{ fill: "#5c6d85", fontSize: 11 }} />
                        <Tooltip
                          formatter={(value, name) => [
                            `${Number(value).toFixed(1)} min`,
                            name === "actual" ? "Actual elapsed" : "Route estimate",
                          ]}
                        />
                        <Bar dataKey="estimate" name="Route estimate" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="actual" name="Actual elapsed" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="fm-chart-legend">
                    <span><i className="fm-legend-swatch estimate" /> Route estimate</span>
                    <span><i className="fm-legend-swatch actual" /> Actual elapsed</span>
                  </div>
                  <p className="fm-chart-footnote">Route estimates are provider estimates, not live traffic predictions.</p>
                </>
              )}
            </article>
          </section>

          <section className="fm-lower-grid">
            <article className="fm-panel">
              <div className="fm-panel-heading">
                <div>
                  <h2>Vehicles needing attention</h2>
                  <p>Current maintenance status</p>
                </div>
                <button className="fm-text-link" onClick={() => onNavigate("vehicles")}>Manage fleet <ArrowRight size={14} /></button>
              </div>
              {!stats ? (
                <p className="fm-empty compact" role="status">Maintenance totals are unavailable until dashboard statistics load.</p>
              ) : !stats.maintenance_vehicles ? (
                <p className="fm-empty compact" role="status">
                  No vehicles are currently marked for maintenance.
                </p>
              ) : maintenanceVehicles.length === 0 ? (
                <p className="fm-empty compact" role="status">
                  {stats.maintenance_vehicles} vehicle(s) require maintenance; none are in the current vehicle preview.
                </p>
              ) : (
                <ul className="fm-maintenance-list">
                  {maintenanceVehicles.slice(0, 5).map((vehicle) => (
                    <li key={vehicle.id}>
                      <span className="fm-maintenance-icon"><CircleAlert size={17} /></span>
                      <span><strong>{vehicle.registration_number}</strong><small>{vehicle.vehicle_type}</small></span>
                      <span className="fm-maintenance-status">{formatStatus(vehicle.status)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="fm-panel">
              <div className="fm-panel-heading">
                <div>
                  <h2>Fleet workspace</h2>
                  <p>Quick access to Fleet Manager operations</p>
                </div>
              </div>
              <div className="fm-quick-links">
                <QuickLink icon={Truck} title="Vehicles" detail="Availability and assignments" onClick={() => onNavigate("vehicles")} />
                <QuickLink icon={Users} title="Drivers" detail="Roster and readiness" onClick={() => onNavigate("drivers")} />
                <QuickLink icon={Route} title="Trips & Routes" detail="Schedules, routes, and GPS" onClick={() => onNavigate("trips")} />
                <QuickLink icon={PackageCheck} title="Shipments" detail="Delivery status and updates" onClick={() => onNavigate("shipments")} />
              </div>
            </article>
          </section>

          <section className="fm-panel fm-vehicle-panel">
            <div className="fm-panel-heading">
              <div>
                <h2>Fleet vehicles</h2>
                <p>Recent vehicles and their current assignments</p>
              </div>
              <button className="fm-text-link" onClick={() => onNavigate("vehicles")}>View all vehicles <ArrowRight size={14} /></button>
            </div>
            {vehicles.length === 0 ? (
              <p className="fm-empty compact" role="status">No vehicle records are available.</p>
            ) : (
              <div className="fm-table-scroll">
                <table className="fm-vehicle-table">
                  <thead>
                    <tr><th>Vehicle</th><th>Type</th><th>Status</th><th>Driver assignment</th></tr>
                  </thead>
                  <tbody>
                    {vehicles.slice(0, 6).map((vehicle) => {
                      const driver = drivers.find((item) => item.id === vehicle.assigned_driver_id);
                      return (
                        <tr key={vehicle.id}>
                          <td><strong>{vehicle.registration_number}</strong></td>
                          <td>{vehicle.vehicle_type}</td>
                          <td><span className={`fm-status-badge fm-status-${(vehicle.status || "unknown").toLowerCase()}`}>{formatStatus(vehicle.status || "UNKNOWN")}</span></td>
                          <td>{driver?.full_name || (vehicle.assigned_driver_id ? `Driver #${vehicle.assigned_driver_id}` : "Unassigned")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}

export default FleetManagerDashboard;
