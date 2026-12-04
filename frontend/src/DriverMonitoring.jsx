import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Clock3,
  MapPin,
  RefreshCcw,
  Search,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import api from "./api";
import "./DriverMonitoring.css";

const VehicleLocationMap = lazy(() => import("./VehicleLocationMap"));
const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const ACTIVE_TRIP_STATUSES = new Set(["IN_PROGRESS", "SCHEDULED"]);

function authHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function requestError(error, fallback) {
  if (error.response?.status === 401) return "Your session expired. Sign in again.";
  if (!error.response) return "Cannot reach the FleetFlow API. Check that the backend is running.";
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : fallback;
}

function formatStatus(value) {
  return (value || "UNKNOWN").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
}

function currentTripForDriver(trips) {
  return [...trips]
    .filter((trip) => ACTIVE_TRIP_STATUSES.has(trip.status))
    .sort((left, right) => {
      const activePriority = (trip) => trip.status === "IN_PROGRESS" ? 0 : 1;
      return activePriority(left) - activePriority(right)
        || Date.parse(left.scheduled_at) - Date.parse(right.scheduled_at);
    });
}

function driverStatus(driver, trip, shipment) {
  if (shipment?.status === "DELAYED") return "DELAYED";
  if (trip?.status === "IN_PROGRESS") return "ON_ROUTE";
  if (!driver.is_available) return "OFF_DUTY";
  if (trip?.status === "SCHEDULED") return "SCHEDULED";
  return "AVAILABLE";
}

function DriverMonitoring({ user, stats }) {
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [trips, setTrips] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [locations, setLocations] = useState([]);
  const [simulations, setSimulations] = useState([]);
  const [simulationVehicleId, setSimulationVehicleId] = useState("");
  const [simulationTripId, setSimulationTripId] = useState("");
  const [simulationInterval, setSimulationInterval] = useState(5);
  const [simulationSaving, setSimulationSaving] = useState(false);
  const [filters, setFilters] = useState({
    query: "",
    status: "ALL",
  });
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [simulationOptionsError, setSimulationOptionsError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [liveState, setLiveState] = useState("Connecting to live updates…");
  const [notice, setNotice] = useState("");
  const detailRequest = useRef(0);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    const requests = await Promise.allSettled([
      api.get("/drivers", { headers: authHeaders() }),
      api.get("/vehicles", { headers: authHeaders() }),
      api.get("/trips", { headers: authHeaders() }),
      api.get("/shipments", { headers: authHeaders() }),
      api.get("/locations/latest", { headers: authHeaders() }),
      api.get("/gps-simulation/status", { headers: authHeaders() }),
    ]);
    const setters = [setDrivers, setVehicles, setTrips, setShipments, setLocations, setSimulations];
    const labels = ["drivers", "vehicles", "trips", "shipments", "vehicle locations", "simulation status"];
    const failures = [];
    const optionFailures = [];
    requests.forEach((result, index) => {
      if (result.status === "fulfilled" && Array.isArray(result.value.data)) {
        setters[index](result.value.data);
        if (index === 4) setLocationError("");
      } else if (result.status === "rejected") {
        const message = requestError(result.reason, `Could not load ${labels[index]}.`);
        failures.push(message);
        if (index === 1 || index === 2) optionFailures.push(message);
        if (index === 4) setLocationError(message);
      } else {
        const message = `The FleetFlow API returned invalid ${labels[index]} data.`;
        failures.push(message);
        if (index === 1 || index === 2) optionFailures.push(message);
        if (index === 4) setLocationError(message);
      }
    });
    setSimulationOptionsError([...new Set(optionFailures)].join(" "));
    setError([...new Set(failures)].join(" "));
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadMonitoring, 0);
    return () => window.clearTimeout(timer);
  }, [loadMonitoring]);

  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    let reconnectDelay = 1000;

    const connect = async () => {
      try {
        const { data } = await api.post("/auth/ws-ticket", {}, {
          headers: authHeaders(),
        });
        if (!active) return;
        const socketUrl = new URL("/ws/updates", API_URL);
        socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
        socketUrl.searchParams.set("ticket", data.ticket);
        socket = new WebSocket(socketUrl);
        socket.onopen = () => {
          reconnectDelay = 1000;
          if (active) setLiveState("Live updates connected");
        };
        socket.onmessage = (message) => {
          if (!active) return;
          try {
            const event = JSON.parse(message.data);
            if (event.type === "location.updated") {
              const nextLocation = {
                id: event.location_id,
                vehicle_id: event.vehicle_id,
                trip_id: event.trip_id,
                latitude: event.latitude,
                longitude: event.longitude,
                source: event.source,
                recorded_at: event.recorded_at,
                recorded_by_user_id: event.recorded_by_user_id,
              };
              setLocations((current) => {
                const existing = current.find((item) => item.vehicle_id === event.vehicle_id);
                if (existing && Date.parse(existing.recorded_at) > Date.parse(nextLocation.recorded_at)) {
                  return current;
                }
                return [
                  ...current.filter((item) => item.vehicle_id !== event.vehicle_id),
                  nextLocation,
                ];
              });
              if (event.source === "SIMULATED") {
                setSimulations((current) => current.map((simulation) => (
                  simulation.vehicle_id === event.vehicle_id
                    ? { ...simulation, last_location: nextLocation }
                    : simulation
                )));
              }
              return;
            }
            if (event.type !== "connected") {
              loadMonitoring();
            }
          } catch {
            setLiveState("Live update received in an unsupported format.");
          }
        };
        socket.onerror = () => {
          if (active) setLiveState("Live updates disconnected; reconnecting…");
        };
        socket.onclose = () => {
          if (!active) return;
          setLiveState("Live updates disconnected; reconnecting…");
          reconnectTimer = window.setTimeout(connect, reconnectDelay);
          reconnectDelay = Math.min(reconnectDelay * 2, 30000);
        };
      } catch {
        if (!active) return;
        setLiveState("Live updates unavailable; retrying…");
        reconnectTimer = window.setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 30000);
      }
    };

    connect();
    return () => {
      active = false;
      window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [loadMonitoring]);

  const vehiclesById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles]
  );
  const shipmentsById = useMemo(
    () => new Map(shipments.map((shipment) => [shipment.id, shipment])),
    [shipments]
  );
  const latestLocationByVehicle = useMemo(
    () => new Map(locations.map((location) => [location.vehicle_id, location])),
    [locations]
  );
  const rows = useMemo(() => drivers.map((driver) => {
    const driverTrips = trips.filter((trip) => trip.driver_id === driver.id);
    const activeTrip = currentTripForDriver(driverTrips)[0] || null;
    const assignedVehicle = activeTrip
      ? vehiclesById.get(activeTrip.vehicle_id)
      : vehicles.find((vehicle) => vehicle.assigned_driver_id === driver.id);
    const shipment = shipmentsById.get(activeTrip?.shipment_id)
      || shipments.find((item) => item.assigned_driver_id === driver.id);
    const location = assignedVehicle
      ? latestLocationByVehicle.get(assignedVehicle.id)
      : null;
    const status = driverStatus(driver, activeTrip, shipment);
    return {
      driver,
      trips: driverTrips,
      activeTrip,
      assignedVehicle,
      shipment,
      location,
      status,
      gpsAvailable: Boolean(location?.source === "GPS"),
    };
  }), [drivers, latestLocationByVehicle, shipments, shipmentsById, trips, vehicles, vehiclesById]);

  const counts = useMemo(() => stats ? ({
    total: stats.total_drivers,
    onRoute: stats.monitoring_summary.on_route,
    delayed: stats.monitoring_summary.delayed,
    offDuty: stats.monitoring_summary.off_duty,
    gpsUnavailable: stats.monitoring_summary.gps_unavailable,
  }) : null, [stats]);
  const activeTrips = useMemo(
    () => trips.filter((trip) => trip.status === "IN_PROGRESS"),
    [trips]
  );
  const selectedSimulation = simulations.find(
    (simulation) => simulation.vehicle_id === Number(simulationVehicleId)
  );
  const selectedTripOptions = activeTrips.filter(
    (trip) => !simulationVehicleId || trip.vehicle_id === Number(simulationVehicleId)
  );
  const selectedSimulationTrip = selectedTripOptions.find(
    (trip) => trip.id === Number(simulationTripId)
  );
  const availableSimulationVehicles = [...new Map(activeTrips.map((trip) => [
    trip.vehicle_id,
    vehiclesById.get(trip.vehicle_id),
  ])).values()].filter(Boolean);

  const visibleRows = useMemo(() => {
    const query = filters.query.trim().toLowerCase();
    return rows.filter((row) => {
      const searchable = [
        row.driver.full_name,
        row.driver.id,
        row.assignedVehicle?.registration_number,
        row.activeTrip?.id,
      ].join(" ").toLowerCase();
      return (!query || searchable.includes(query))
        && (filters.status === "ALL" || row.status === filters.status);
    });
  }, [filters.query, filters.status, rows]);

  const openDriverDetails = async (driver) => {
    const requestId = detailRequest.current + 1;
    detailRequest.current = requestId;
    setSelectedDriver(driver);
    setAttendance(null);
    setAttendanceError("");
    setAttendanceLoading(true);
    try {
      const { data } = await api.get(`/drivers/${driver.id}/attendance`, {
        headers: authHeaders(),
      });
      if (detailRequest.current === requestId) setAttendance(data);
    } catch (requestErrorValue) {
      if (detailRequest.current === requestId) {
        setAttendanceError(requestError(requestErrorValue, "Attendance history could not be loaded."));
      }
    } finally {
      if (detailRequest.current === requestId) setAttendanceLoading(false);
    }
  };

  const closeDetails = () => {
    detailRequest.current += 1;
    setSelectedDriver(null);
    setAttendance(null);
    setAttendanceError("");
  };

  const startSimulation = async (event) => {
    event.preventDefault();
    if (
      !simulationVehicleId
      || !selectedSimulationTrip
      || selectedSimulationTrip.vehicle_id !== Number(simulationVehicleId)
      || Number(simulationInterval) < 1
      || Number(simulationInterval) > 60
    ) {
      setError("Select an in-progress vehicle and trip to start simulation.");
      return;
    }
    setSimulationSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post(
        `/gps-simulation/vehicles/${simulationVehicleId}/start`,
        {
          trip_id: Number(simulationTripId),
          interval_seconds: Number(simulationInterval),
        },
        { headers: authHeaders() }
      );
      setSimulations((current) => [
        ...current.filter((item) => item.vehicle_id !== data.vehicle_id),
        data,
      ]);
      setNotice(`SIMULATION RUNNING for vehicle #${data.vehicle_id}. Coordinates are software-generated.`);
      await loadMonitoring();
    } catch (requestErrorValue) {
      setError(requestError(requestErrorValue, "GPS simulation could not be started."));
    } finally {
      setSimulationSaving(false);
    }
  };

  const stopSimulation = async (vehicleId) => {
    setSimulationSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post(
        `/gps-simulation/vehicles/${vehicleId}/stop`,
        {},
        { headers: authHeaders() }
      );
      setSimulations((current) => [
        ...current.filter((item) => item.vehicle_id !== vehicleId),
        data,
      ]);
      setNotice(`SIMULATION STOPPED for vehicle #${vehicleId}.`);
    } catch (requestErrorValue) {
      setError(requestError(requestErrorValue, "GPS simulation could not be stopped."));
    } finally {
      setSimulationSaving(false);
    }
  };

  const selectedRow = selectedDriver
    ? rows.find((row) => row.driver.id === selectedDriver.id)
    : null;
  const atStopCount = "—";

  return (
    <section className="driver-monitoring page-panel">
      <header className="monitoring-heading">
        <div>
          <p className="eyebrow">Fleet operations</p>
          <h1>Driver Monitoring</h1>
          <p>Fleet-wide driver, trip, and last-reported vehicle location status.</p>
        </div>
        <button className="secondary-button" onClick={loadMonitoring} disabled={loading}>
          <RefreshCcw size={16} /> Refresh
        </button>
      </header>

      <div className="monitoring-live" role="status">
        <span className={liveState === "Live updates connected" ? "monitoring-live-dot connected" : "monitoring-live-dot"} />
        <span>{liveState}</span>
      </div>
      {error && <p className="api-message error-message" role="alert">{error}</p>}
      {notice && <p className="api-message success-message" role="status">{notice}</p>}

      <section className="monitoring-simulation panel" aria-labelledby="gps-simulation-title">
        <div className="monitoring-simulation-heading">
          <div>
            <h2 id="gps-simulation-title">Software GPS simulator</h2>
            <p>Moves vehicles along their saved trip route. Simulated points are labeled SIMULATED.</p>
          </div>
        </div>
        {["ADMIN", "FLEET_MANAGER"].includes(user?.role) ? (
          <form className="monitoring-simulation-controls" onSubmit={startSimulation}>
            <label>
              <span>Vehicle with an in-progress trip</span>
              <select
                value={simulationVehicleId}
                onChange={(event) => {
                  setSimulationVehicleId(event.target.value);
                  setSimulationTripId("");
                }}
                disabled={simulationSaving || loading || Boolean(simulationOptionsError) || availableSimulationVehicles.length === 0}
              >
                <option value="">Select vehicle</option>
                {availableSimulationVehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.registration_number} · Vehicle #{vehicle.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Trip and route</span>
              <select
                value={simulationTripId}
                onChange={(event) => setSimulationTripId(event.target.value)}
                disabled={simulationSaving || loading || Boolean(simulationOptionsError) || !simulationVehicleId || selectedTripOptions.length === 0}
              >
                <option value="">Select trip</option>
                {selectedTripOptions.map((trip) => (
                  <option key={trip.id} value={trip.id}>
                    Trip #{trip.id} · {shipmentsById.get(trip.shipment_id)?.pickup_location
                      || `${trip.origin_latitude.toFixed(4)}, ${trip.origin_longitude.toFixed(4)}`}
                    {" → "}
                    {shipmentsById.get(trip.shipment_id)?.delivery_location
                      || `${trip.destination_latitude.toFixed(4)}, ${trip.destination_longitude.toFixed(4)}`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Update interval (seconds)</span>
              <input
                type="number"
                min="1"
                max="60"
                value={simulationInterval}
                onChange={(event) => setSimulationInterval(event.target.value)}
                disabled={simulationSaving}
              />
            </label>
            <button
              className="primary-button"
              type="submit"
              disabled={
                simulationSaving
                || loading
                || Boolean(simulationOptionsError)
                || !simulationVehicleId
                || !selectedSimulationTrip
                || selectedSimulationTrip.vehicle_id !== Number(simulationVehicleId)
                || Number(simulationInterval) < 1
                || Number(simulationInterval) > 60
                || selectedSimulation?.status === "RUNNING"
              }
            >
              {simulationSaving ? "Working…" : "Start simulation"}
            </button>
          </form>
        ) : (
          <p className="monitoring-simulation-readonly">Monitoring access is read-only for your role.</p>
        )}
        {simulationOptionsError && (
          <p className="monitoring-simulation-empty" role="alert">
            Vehicle and trip options could not be loaded: {simulationOptionsError}
          </p>
        )}
        {["ADMIN", "FLEET_MANAGER"].includes(user?.role) && !loading && !simulationOptionsError && availableSimulationVehicles.length === 0 && (
          <p className="monitoring-simulation-empty" role="status">
            No vehicles have an in-progress trip. Start a trip before selecting a vehicle for simulation.
          </p>
        )}
        {simulationVehicleId && !loading && selectedTripOptions.length === 0 && (
          <p className="monitoring-simulation-empty" role="status">
            No in-progress trip is assigned to this vehicle.
          </p>
        )}
        {simulations.length === 0 ? (
          <p className="monitoring-simulation-empty">SIMULATION STOPPED — no simulator is running in this backend process.</p>
        ) : (
          <div className="monitoring-simulation-list">
            {simulations.map((simulation) => {
              const vehicle = vehiclesById.get(simulation.vehicle_id);
              return (
                <article key={simulation.vehicle_id}>
                  <div>
                    <strong>{vehicle?.registration_number || `Vehicle #${simulation.vehicle_id}`}</strong>
                    <span className={simulation.status === "RUNNING" ? "simulation-running" : ""}>
                      SIMULATION {simulation.status}
                    </span>
                  </div>
                  <p>Trip #{simulation.trip_id} · Last location {simulation.last_location
                    ? `${simulation.last_location.latitude.toFixed(5)}, ${simulation.last_location.longitude.toFixed(5)}`
                    : "not yet recorded"}</p>
                  <p>LAST UPDATED · {formatDate(simulation.last_location?.recorded_at)}</p>
                  {["ADMIN", "FLEET_MANAGER"].includes(user?.role) && simulation.status === "RUNNING" && (
                    <button className="monitoring-stop-button" onClick={() => stopSimulation(simulation.vehicle_id)} disabled={simulationSaving}>
                      Stop simulation
                    </button>
                  )}
                  {simulation.error && <p className="monitoring-simulation-error">{simulation.error}</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="monitoring-summary" aria-label="Fleet driver summary">
        <SummaryCard icon={Users} label="Total drivers" value={error || !counts ? "—" : counts.total} detail="Registered driver profiles" />
        <SummaryCard icon={Activity} label="On route" value={error || !counts ? "—" : counts.onRoute} detail="Trip status is in progress" />
        <SummaryCard icon={MapPin} label="At stop" value={atStopCount} detail="Stop state is not recorded" muted />
        <SummaryCard icon={Clock3} label="Delayed" value={error || !counts ? "—" : counts.delayed} detail="Linked shipment marked delayed" />
        <SummaryCard icon={ShieldAlert} label="Off duty" value={error || !counts ? "—" : counts.offDuty} detail="Unavailable, with no active trip" />
        <SummaryCard icon={MapPin} label="GPS unavailable" value={error || !counts ? "—" : counts.gpsUnavailable} detail="No latest device GPS report" />
      </div>

      <Suspense fallback={<p className="api-message" role="status">Loading vehicle location map…</p>}>
        <VehicleLocationMap
          locations={locations}
          trips={trips}
          vehicles={vehicles}
          drivers={drivers}
          loading={loading}
          error={locationError}
        />
      </Suspense>

      <section className="monitoring-table-panel panel" aria-labelledby="monitoring-drivers-title">
        <div className="monitoring-table-heading">
          <div>
            <h2 id="monitoring-drivers-title">All drivers</h2>
            <p>Location and vehicle fields are populated only when available from FleetFlow.</p>
          </div>
          <span>{visibleRows.length} of {drivers.length}</span>
        </div>
        <div className="monitoring-filters">
          <label className="monitoring-search">
            <span>Search driver, vehicle, or trip</span>
            <span className="monitoring-search-control">
              <Search size={16} />
              <input
                value={filters.query}
                onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))}
                placeholder="Name, ID, registration, trip ID"
              />
            </span>
          </label>
          <label>
            <span>Driver status</span>
            <select
              value={filters.status}
              onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}
            >
              <option value="ALL">All statuses</option>
              <option value="ON_ROUTE">On route</option>
              <option value="DELAYED">Delayed</option>
              <option value="OFF_DUTY">Off duty / unavailable</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="AVAILABLE">Available</option>
            </select>
          </label>
          <label>
            <span>Region</span>
            <select disabled aria-label="Region filter unavailable">
              <option>Region data not available</option>
            </select>
          </label>
        </div>
        {loading && drivers.length === 0 ? (
          <p className="monitoring-empty" role="status">Loading driver monitoring data…</p>
        ) : visibleRows.length === 0 ? (
          <p className="monitoring-empty" role="status">
            {drivers.length === 0 ? "No driver records are available." : "No drivers match the selected filters."}
          </p>
        ) : (
          <div className="monitoring-table-scroll">
            <table className="monitoring-table">
              <thead>
                <tr>
                  <th>Driver</th>
                  <th>Vehicle</th>
                  <th>Current trip</th>
                  <th>Current location</th>
                  <th>Speed</th>
                  <th>Status</th>
                  <th>Next stop</th>
                  <th>ETA</th>
                  <th>GPS source</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const nextStop = row.shipment
                    ? row.activeTrip?.status === "IN_PROGRESS"
                      ? row.shipment.delivery_location
                      : row.shipment.pickup_location
                    : null;
                  return (
                    <tr key={row.driver.id}>
                      <td><strong>{row.driver.full_name}</strong><small>Driver #{row.driver.id}</small></td>
                      <td>{row.assignedVehicle?.registration_number || "Unassigned"}</td>
                      <td>{row.activeTrip ? `#${row.activeTrip.id} · ${formatStatus(row.activeTrip.status)}` : "No active trip"}</td>
                      <td>
                        {row.location ? (
                          <>
                            <span>{row.location.latitude.toFixed(5)}, {row.location.longitude.toFixed(5)}</span>
                            <small>{formatDate(row.location.recorded_at)}</small>
                          </>
                        ) : "Not available"}
                      </td>
                      <td>Not available</td>
                      <td><span className={`monitoring-status status-${row.status.toLowerCase()}`}>{formatStatus(row.status)}</span></td>
                      <td>{nextStop || "Not available"}</td>
                      <td>{formatDate(row.activeTrip?.estimated_arrival || row.shipment?.estimated_arrival)}</td>
                      <td>{row.location?.source === "GPS" ? "GPS · last reported" : row.location?.source === "SIMULATED" ? "SIMULATED" : "Unavailable"}</td>
                      <td><button className="monitoring-details-button" onClick={() => openDriverDetails(row.driver)}>View</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="monitoring-data-note">
          At-stop state, speed, and region are not stored in current FleetFlow data. GPS timestamps are last-reported values; no device heartbeat or offline threshold is available.
        </p>
      </section>

      {selectedRow && (
        <DriverDetails
          row={selectedRow}
          attendance={attendance}
          attendanceLoading={attendanceLoading}
          attendanceError={attendanceError}
          shipments={shipments}
          onClose={closeDetails}
        />
      )}
      {!["ADMIN", "FLEET_MANAGER", "DISPATCHER"].includes(user?.role) && (
        <p className="monitoring-access-note">Fleet-wide driver monitoring is not available for this role.</p>
      )}
    </section>
  );
}

function SummaryCard({ icon: Icon, label, value, detail, muted = false }) {
  return (
    <article className={`monitoring-summary-card panel ${muted ? "monitoring-summary-muted" : ""}`}>
      <span className="monitoring-summary-icon"><Icon size={18} /></span>
      <span className="monitoring-summary-label">{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function DriverDetails({ row, attendance, attendanceLoading, attendanceError, shipments, onClose }) {
  const tripHistory = [...row.trips].sort(
    (left, right) => Date.parse(right.scheduled_at) - Date.parse(left.scheduled_at)
  );
  const driverShipments = shipments.filter((shipment) => shipment.assigned_driver_id === row.driver.id);
  const completed = tripHistory.filter((trip) => trip.status === "COMPLETED");
  const onTime = completed.filter((trip) => (
    Number.isFinite(Date.parse(trip.completed_at))
    && Number.isFinite(Date.parse(trip.estimated_arrival))
  ));
  const onTimePercent = onTime.length
    ? `${Math.round(onTime.filter((trip) => Date.parse(trip.completed_at) <= Date.parse(trip.estimated_arrival)).length / onTime.length * 100)}%`
    : "Not available";

  return (
    <div className="monitoring-detail-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside className="monitoring-detail-panel" role="dialog" aria-modal="true" aria-labelledby="monitoring-detail-title">
        <header>
          <div>
            <p className="eyebrow">Driver profile</p>
            <h2 id="monitoring-detail-title">{row.driver.full_name}</h2>
            <span>Driver #{row.driver.id}</span>
          </div>
          <button className="monitoring-close-button" aria-label="Close driver details" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="monitoring-detail-content">
          <section>
            <h3>Profile and assignment</h3>
            <dl>
              <DetailValue label="Licence" value={row.driver.license_number} />
              <DetailValue label="Phone" value={row.driver.phone || "Not available"} />
              <DetailValue label="Availability" value={row.driver.is_available ? "Available" : "Unavailable"} />
              <DetailValue label="Vehicle" value={row.assignedVehicle?.registration_number || "Unassigned"} />
              <DetailValue label="Current trip" value={row.activeTrip ? `#${row.activeTrip.id} · ${formatStatus(row.activeTrip.status)}` : "No active trip"} />
              <DetailValue label="Current location" value={row.location ? `${row.location.latitude.toFixed(5)}, ${row.location.longitude.toFixed(5)} · ${row.location.source}` : "Not available"} />
            </dl>
          </section>
          <section>
            <h3>Performance from recorded trips</h3>
            <dl>
              <DetailValue label="Completed trips" value={completed.length} />
              <DetailValue label="On-time completion" value={onTimePercent} />
              <DetailValue label="Eligible completion records" value={onTime.length} />
            </dl>
          </section>
          <section>
            <h3>Attendance</h3>
            {attendanceLoading ? <p role="status">Loading attendance…</p>
              : attendanceError ? <p className="monitoring-detail-error" role="alert">{attendanceError}</p>
                : attendance?.events?.length ? (
                  <ul className="monitoring-event-list">
                    {attendance.events.map((event) => (
                      <li key={event.id}><strong>{formatStatus(event.status)}</strong><span>{formatDate(event.attendance_date)}</span></li>
                    ))}
                  </ul>
                ) : <p>No attendance events recorded.</p>}
          </section>
          <section>
            <h3>Trip history</h3>
            {tripHistory.length ? (
              <ul className="monitoring-event-list">
                {tripHistory.map((trip) => (
                  <li key={trip.id}>
                    <strong>Trip #{trip.id} · {formatStatus(trip.status)}</strong>
                    <span>{formatDate(trip.scheduled_at)} · ETA {formatDate(trip.estimated_arrival)}</span>
                  </li>
                ))}
              </ul>
            ) : <p>No trips recorded.</p>}
          </section>
          <section>
            <h3>Shipments</h3>
            {driverShipments.length ? (
              <ul className="monitoring-event-list">
                {driverShipments.map((shipment) => (
                  <li key={shipment.id}>
                    <strong>{shipment.tracking_number} · {formatStatus(shipment.status)}</strong>
                    <span>{shipment.pickup_location} to {shipment.delivery_location}</span>
                  </li>
                ))}
              </ul>
            ) : <p>No assigned shipments.</p>}
          </section>
          <p className="monitoring-data-note">Performance is calculated from stored completed trips only. No speed, region, or at-stop events are available.</p>
        </div>
      </aside>
    </div>
  );
}

function DetailValue({ label, value }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

export default DriverMonitoring;
