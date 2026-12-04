import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Clock3,
  IdCard,
  MapPin,
  PackageCheck,
  Pencil,
  RefreshCcw,
  Shield,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import api from "./api";
import "./DriverProfile.css";

const VehicleLocationMap = lazy(() => import("./VehicleLocationMap"));
const PROFILE_ROLES = ["ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"];

function authHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function errorMessage(error, resource) {
  if (error.response?.status === 401) return "Your session expired. Sign in again.";
  if (!error.response) return "Cannot reach the FleetFlow API. Check that the backend is running.";
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : `${resource} could not be loaded.`;
}

function formatStatus(status) {
  return (status || "UNKNOWN").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
}

function initials(name) {
  return (name || "Driver")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function DriverProfile({ user, initialDriverId = "", onBack, onOpenVehicle }) {
  const isDriver = user?.role === "DRIVER";
  const canManage = ["ADMIN", "FLEET_MANAGER"].includes(user?.role);
  const isAdmin = user?.role === "ADMIN";
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [trips, setTrips] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [locations, setLocations] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedId, setSelectedId] = useState(initialDriverId);
  const [attendance, setAttendance] = useState(null);
  const [performance, setPerformance] = useState(null);
  const [attendanceError, setAttendanceError] = useState("");
  const [performanceError, setPerformanceError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [performanceLoading, setPerformanceLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState(null);

  const loadProfileData = useCallback(async () => {
    setLoading(true);
    const requests = await Promise.allSettled([
      api.get("/drivers", { headers: authHeaders() }),
      api.get("/vehicles", { headers: authHeaders() }),
      api.get("/trips", { headers: authHeaders() }),
      api.get("/shipments", { headers: authHeaders() }),
      api.get("/locations/latest", { headers: authHeaders() }),
      user?.role === "ADMIN"
        ? api.get("/auth/users", { headers: authHeaders() })
        : user?.role === "FLEET_MANAGER"
          ? api.get("/drivers/accounts", { headers: authHeaders() })
          : Promise.resolve({ data: [] }),
    ]);
    const labels = ["driver profiles", "vehicles", "trips", "shipments", "vehicle locations", "linked accounts"];
    const setters = [setDrivers, setVehicles, setTrips, setShipments, setLocations, setAccounts];
    const failures = [];
    requests.forEach((result, index) => {
      if (result.status === "fulfilled" && Array.isArray(result.value.data)) {
        setters[index](result.value.data);
      } else if (result.status === "rejected") {
        failures.push(errorMessage(result.reason, labels[index]));
        if (index === 0) setDrivers([]);
      } else {
        failures.push(`The FleetFlow API returned invalid ${labels[index]} data.`);
      }
    });
    setError([...new Set(failures)].join(" "));
    setLoading(false);
  }, [user?.role]);

  useEffect(() => {
    const timer = window.setTimeout(loadProfileData, 0);
    return () => window.clearTimeout(timer);
  }, [loadProfileData]);

  const selectedDriver = useMemo(
    () => drivers.find((driver) => driver.id === Number(selectedId)) || drivers[0] || null,
    [drivers, selectedId]
  );
  const selectedTrips = useMemo(
    () => selectedDriver
      ? trips.filter((trip) => trip.driver_id === selectedDriver.id)
        .sort((left, right) => Date.parse(right.scheduled_at) - Date.parse(left.scheduled_at))
      : [],
    [selectedDriver, trips]
  );
  const currentTrip = selectedTrips.find((trip) => trip.status === "IN_PROGRESS") || null;
  const assignedVehicle = useMemo(() => {
    if (!selectedDriver) return null;
    if (currentTrip) return vehicles.find((vehicle) => vehicle.id === currentTrip.vehicle_id) || null;
    return vehicles.find((vehicle) => vehicle.assigned_driver_id === selectedDriver.id) || null;
  }, [currentTrip, selectedDriver, vehicles]);
  const driverShipments = useMemo(
    () => selectedDriver
      ? shipments.filter((shipment) => shipment.assigned_driver_id === selectedDriver.id)
      : [],
    [selectedDriver, shipments]
  );
  const currentShipment = driverShipments.find((shipment) => shipment.id === currentTrip?.shipment_id)
    || driverShipments.find((shipment) => ["IN_TRANSIT", "DELAYED", "ASSIGNED"].includes(shipment.status))
    || null;
  const currentTripShipment = driverShipments.find(
    (shipment) => shipment.id === currentTrip?.shipment_id
  ) || null;
  const driverLocations = useMemo(() => (
    assignedVehicle
      ? locations.filter((location) => location.vehicle_id === assignedVehicle.id)
      : []
  ), [assignedVehicle, locations]);
  const latestLocation = useMemo(
    () => [...driverLocations].sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))[0] || null,
    [driverLocations]
  );
  const linkedAccount = selectedDriver
    ? accounts.find((account) => account.id === selectedDriver.user_id)
    : null;
  const isOwnProfile = Boolean(isDriver && selectedDriver?.user_id === user.id);
  const canViewPersonal = Boolean(canManage || isOwnProfile);
  const currentStatus = currentTrip
    ? "On Trip"
    : selectedDriver?.is_available
      ? "Available"
      : "Off Duty";
  const locationIsStale = latestLocation
    ? currentTime > 0
      && currentTime - Date.parse(latestLocation.recorded_at) > 15 * 60 * 1000
    : false;

  useEffect(() => {
    const timer = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    const interval = window.setInterval(() => setCurrentTime(Date.now()), 60 * 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!selectedDriver) return undefined;
    let active = true;
    const fetchPerformance = async () => {
      setPerformance(null);
      setPerformanceError("");
      setPerformanceLoading(true);
      try {
        const { data } = await api.get(
          `/drivers/${selectedDriver.id}/performance`,
          { headers: authHeaders() }
        );
        if (active) setPerformance(data);
      } catch (requestError) {
        if (active) {
          setPerformance(null);
          setPerformanceError(errorMessage(requestError, "Driver performance"));
        }
      } finally {
        if (active) setPerformanceLoading(false);
      }
    };
    const timer = window.setTimeout(fetchPerformance, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selectedDriver]);

  useEffect(() => {
    if (!selectedDriver) {
      return undefined;
    }
    let active = true;
    const fetchAttendance = async () => {
      setAttendance(null);
      setAttendanceError("");
      setAttendanceLoading(true);
      try {
        const { data } = await api.get(`/drivers/${selectedDriver.id}/attendance`, {
          headers: authHeaders(),
        });
        if (active) {
          setAttendance(data);
          setAttendanceError("");
        }
      } catch (requestError) {
        if (active) {
          setAttendance(null);
          setAttendanceError(errorMessage(requestError, "Attendance history"));
        }
      } finally {
        if (active) setAttendanceLoading(false);
      }
    };
    const timer = window.setTimeout(fetchAttendance, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selectedDriver]);

  const openEditor = () => {
    if (!selectedDriver) return;
    setDraft({
      full_name: selectedDriver.full_name || "",
      phone: selectedDriver.phone || "",
      license_number: selectedDriver.license_number || "",
      is_available: selectedDriver.is_available,
    });
    setNotice("");
    setEditOpen(true);
  };

  const saveDriver = async (event) => {
    event.preventDefault();
    if (!selectedDriver || !draft) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.patch(`/drivers/${selectedDriver.id}`, {
        ...draft,
        phone: draft.phone.trim() || null,
      }, { headers: authHeaders() });
      setEditOpen(false);
      setNotice("Driver profile updated.");
      await loadProfileData();
    } catch (requestError) {
      setError(errorMessage(requestError, "Driver profile"));
    } finally {
      setSaving(false);
    }
  };

  const updateVehicle = async (event) => {
    if (!selectedDriver) return;
    const vehicleId = event.target.value ? Number(event.target.value) : null;
    if (assignedVehicle?.id === vehicleId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.patch(
        `/drivers/${selectedDriver.id}/vehicle`,
        { vehicle_id: vehicleId },
        { headers: authHeaders() }
      );
      setNotice("Vehicle assignment updated.");
      await loadProfileData();
    } catch (requestError) {
      setError(errorMessage(requestError, "Vehicle assignment"));
      await loadProfileData();
    } finally {
      setSaving(false);
    }
  };

  const toggleAccount = async () => {
    if (!isAdmin || !selectedDriver?.user_id || !linkedAccount) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.patch(`/auth/users/${linkedAccount.id}`, {
        is_active: !linkedAccount.is_active,
      }, { headers: authHeaders() });
      setNotice(linkedAccount.is_active ? "Driver account deactivated." : "Driver account activated.");
      await loadProfileData();
    } catch (requestError) {
      setError(errorMessage(requestError, "Driver account"));
    } finally {
      setSaving(false);
    }
  };

  if (!PROFILE_ROLES.includes(user?.role)) {
    return <p className="driver-profile-access" role="alert">You do not have permission to access driver profiles.</p>;
  }

  return (
    <section className="driver-profile-page page-panel">
      <header className="driver-profile-heading">
        <div>
          <p className="eyebrow">{isDriver ? "Personal driver workspace" : "Fleet operations"}</p>
          <h1>Driver Profile</h1>
          <p>{isDriver ? "Your profile, assignments, trip history, and recorded performance." : "Profile and operational information available to your role."}</p>
        </div>
        <div className="driver-profile-heading-actions">
          {!isDriver && onBack && (
            <button className="secondary-button" onClick={onBack}>Back to drivers</button>
          )}
          <button className="secondary-button" onClick={loadProfileData} disabled={loading}>
            <RefreshCcw size={16} /> Refresh
          </button>
        </div>
      </header>

      {error && <p className="api-message error-message" role="alert">{error}</p>}
      {notice && <p className="api-message success-message" role="status">{notice}</p>}
      {!isDriver && drivers.length > 0 && (
        <label className="driver-profile-picker">
          <span>Select driver</span>
          <select
            value={selectedDriver?.id || ""}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id}>{driver.full_name} · Driver #{driver.id}</option>
            ))}
          </select>
        </label>
      )}

      {loading && drivers.length === 0 ? (
        <p className="driver-profile-empty" role="status">Loading driver profile…</p>
      ) : !selectedDriver ? (
        <p className="driver-profile-empty">
          {isDriver ? "No driver profile is linked to your account yet." : "No driver profiles are available."}
        </p>
      ) : (
        <>
          <article className="driver-profile-hero panel">
            <div className="driver-profile-identity">
              <div className="driver-profile-avatar" aria-label="Default profile avatar">
                {initials(selectedDriver.full_name)}
              </div>
              <div>
                <p className="driver-profile-kicker">Driver #{selectedDriver.id}</p>
                <h2>{selectedDriver.full_name}</h2>
                <div className="driver-profile-status">
                  <span className={`driver-profile-status-dot ${currentStatus.toLowerCase().replaceAll(" ", "-")}`} />
                  {currentStatus}
                </div>
                <p className="driver-profile-overview-meta">
                  {canViewPersonal
                    ? `${selectedDriver.phone || "Phone not provided"} · ${isOwnProfile ? user.email : linkedAccount?.email || "Email not available"}`
                    : "Personal contact details are restricted for your role"}
                </p>
                <p className="driver-profile-overview-meta">
                  Location: {latestLocation
                    ? `${latestLocation.latitude.toFixed(5)}, ${latestLocation.longitude.toFixed(5)}`
                    : "Location unavailable"}
                </p>
              </div>
            </div>
            {canManage && (
              <div className="driver-profile-actions">
                <button className="secondary-button" onClick={openEditor}><Pencil size={15} /> Edit profile</button>
                {isAdmin && linkedAccount && (
                  <button
                    className={linkedAccount.is_active ? "driver-profile-danger-button" : "primary-button"}
                    onClick={toggleAccount}
                    disabled={saving}
                  >
                    {linkedAccount.is_active ? "Deactivate account" : "Activate account"}
                  </button>
                )}
              </div>
            )}
          </article>

          <div className="driver-profile-grid">
            <section className="driver-profile-card panel">
              <header><UserRound size={18} /><h2>Personal information</h2></header>
              <dl>
                <ProfileField label="Driver ID" value={`#${selectedDriver.id}`} />
                <ProfileField label="Full name" value={selectedDriver.full_name} />
                {canViewPersonal ? (
                  <>
                    <ProfileField
                      label="Email"
                      value={isOwnProfile
                        ? user.email
                        : linkedAccount?.email || "Not available"}
                    />
                    <ProfileField label="Phone" value={selectedDriver.phone || "Not provided"} />
                  </>
                ) : (
                  <>
                    <ProfileField label="Email" value="Restricted for Dispatcher role" />
                    <ProfileField label="Phone" value="Restricted for Dispatcher role" />
                  </>
                )}
                <ProfileField label="Address" value="Not stored" />
                <ProfileField label="Emergency contact" value="Not stored" />
                <ProfileField
                  label="Account status"
                  value={linkedAccount
                    ? linkedAccount.is_active ? "Active" : "Inactive"
                    : isOwnProfile
                      ? user.is_active ? "Active" : "Inactive"
                      : "Not available"}
                />
              </dl>
              <p className="driver-profile-note">Profile photos are not stored; initials are shown as the default avatar.</p>
            </section>

            <section className="driver-profile-card panel">
              <header><IdCard size={18} /><h2>License information</h2></header>
              <dl>
                {canViewPersonal
                  ? <ProfileField label="License number" value={selectedDriver.license_number || "Not provided"} />
                  : <ProfileField label="License number" value="Restricted for Dispatcher role" />}
                <ProfileField label="License type" value="Not stored" />
                <ProfileField label="Issue date" value="Not stored" />
                <ProfileField label="Expiry date" value="Not stored" />
                <ProfileField label="License document" value="Document storage is not supported" />
                <ProfileField label="Verification status" value="Not stored" />
              </dl>
              {canViewPersonal && (
                <p className="driver-profile-note">
                  The current driver record has no license expiry, document, or verification fields. No verification action is available.
                </p>
              )}
            </section>

            <section className="driver-profile-card panel">
              <header><Truck size={18} /><h2>Assigned vehicle</h2></header>
              <dl>
                <ProfileField label="Registration" value={assignedVehicle?.registration_number || "No vehicle assigned"} />
                <ProfileField label="Vehicle type" value={assignedVehicle?.vehicle_type || "Not available"} />
                <ProfileField label="Fuel type" value={assignedVehicle?.fuel_type || "Not available"} />
                <ProfileField label="Capacity" value={assignedVehicle ? assignedVehicle.capacity : "Not available"} />
                <ProfileField label="Vehicle ID" value={assignedVehicle ? `#${assignedVehicle.id}` : "Not available"} />
                <ProfileField label="Vehicle status" value={assignedVehicle ? formatStatus(assignedVehicle.status) : "Not available"} />
                <ProfileField label="Assignment date" value={assignedVehicle ? "Not recorded" : "Not assigned"} />
              </dl>
              {assignedVehicle && onOpenVehicle && (
                <button
                  type="button"
                  className="table-button driver-profile-vehicle-link"
                  onClick={() => onOpenVehicle(assignedVehicle.id)}
                >
                  View vehicle record
                </button>
              )}
              {canManage && (
                <label className="driver-profile-assignment">
                  <span>Change vehicle</span>
                  <select
                    value={assignedVehicle?.id || ""}
                    onChange={updateVehicle}
                    disabled={saving}
                  >
                    <option value="">Unassign vehicle</option>
                    {vehicles.map((vehicle) => (
                      <option
                        key={vehicle.id}
                        value={vehicle.id}
                        disabled={Boolean(
                          vehicle.id !== assignedVehicle?.id
                          && vehicle.assigned_driver_id != null
                        )}
                      >
                        {vehicle.registration_number} · {vehicle.vehicle_type} · {formatStatus(vehicle.status)}
                      </option>
                    ))}
                  </select>
                  <small>Choose an unassigned vehicle. Server-side availability and active-trip rules apply.</small>
                </label>
              )}
            </section>

            <section className="driver-profile-card panel">
              <header><ActivityIcon /><h2>Driver status</h2></header>
              <dl>
                <ProfileField label="Current status" value={currentStatus} />
                <ProfileField label="At Stop" value="Not represented in current trip status data" />
                <ProfileField label="Availability" value={selectedDriver.is_available ? "Available" : "Unavailable"} />
                <ProfileField label="Current trip" value={currentTrip ? `#${currentTrip.id}` : "No active trip"} />
              </dl>
              <p className="driver-profile-note">
                Status reflects the existing trip state and driver availability. No separate At Stop status is stored.
              </p>
            </section>

            <section className="driver-profile-card panel">
              <header><Shield size={18} /><h2>Driver performance</h2></header>
              {performanceError && <p className="api-message error-message" role="alert">{performanceError}</p>}
              <dl>
                <ProfileField
                  label="Completed trips"
                  value={performanceLoading ? "Loading…" : performance?.completed_trips ?? "Not available"}
                />
                <ProfileField label="Pending trips" value={selectedTrips.filter((trip) => trip.status === "SCHEDULED").length} />
                <ProfileField
                  label="Successful deliveries"
                  value={performanceLoading ? "Loading…" : performance?.successful_deliveries ?? "Not available"}
                />
                <ProfileField
                  label="Delayed deliveries"
                  value={performanceLoading ? "Loading…" : performance?.delayed_deliveries ?? "Not available"}
                />
                <ProfileField
                  label="On-time delivery (recorded ETA)"
                  value={performanceLoading
                    ? "Loading…"
                    : performance?.on_time_delivery_percentage == null
                      ? "Not available"
                      : `${performance.on_time_delivery_percentage}%`}
                />
                <ProfileField label="Distance travelled" value="Not recorded" />
              </dl>
              <p className="driver-profile-note">
                Delivery rate compares completed shipment-trip timestamps with their recorded ETAs
                ({performance
                  ? `${performance.on_time_delivery_sample_size} eligible trips`
                  : "sample size unavailable"}). Actual distance travelled is not recorded.
              </p>
            </section>
          </div>

          <section className="driver-profile-card panel">
            <header><Truck size={18} /><h2>Current trip</h2></header>
            {currentTrip ? (
              <>
                <dl>
                  <ProfileField label="Trip ID" value={`#${currentTrip.id}`} />
                  <ProfileField label="Status" value={formatStatus(currentTrip.status)} />
                  <ProfileField label="Pickup" value={currentTripShipment?.pickup_location || `${currentTrip.origin_latitude}, ${currentTrip.origin_longitude}`} />
                  <ProfileField label="Destination" value={currentTripShipment?.delivery_location || `${currentTrip.destination_latitude}, ${currentTrip.destination_longitude}`} />
                  <ProfileField label="Trip start" value={formatDate(currentTrip.started_at || currentTrip.scheduled_at)} />
                  <ProfileField label="Shipment ID" value={currentTripShipment ? `#${currentTripShipment.id} · ${currentTripShipment.tracking_number}` : "No shipment assigned"} />
                  <ProfileField label="Shipment status" value={currentTripShipment ? formatStatus(currentTripShipment.status) : "Not available"} />
                  <ProfileField label="Next stop" value="Not available in recorded trip data" />
                  <ProfileField label="ETA" value={formatDate(currentTrip.estimated_arrival)} />
                </dl>
                <p className="driver-profile-note">The ETA is a routing estimate saved for this trip, not a live-traffic prediction.</p>
              </>
            ) : <p className="driver-profile-empty">No active trip is recorded for this driver.</p>}
          </section>

          <section className="driver-profile-card driver-profile-map-card panel">
            <header><MapPin size={18} /><h2>GPS and current route</h2></header>
            <div className="driver-profile-location-summary">
              <div><span>Latest location</span><strong>{latestLocation
                ? `${latestLocation.latitude.toFixed(5)}, ${latestLocation.longitude.toFixed(5)}`
                : "Location unavailable"}</strong></div>
              <div><span>GPS data status</span><strong>{latestLocation
                ? locationIsStale ? "Stale (over 15 min old)" : "Recorded location available"
                : "Location unavailable"}</strong></div>
              <div><span>Source</span><strong>{latestLocation?.source === "GPS"
                ? "Device GPS (client-reported; hardware not verified)"
                : latestLocation?.source === "SIMULATED"
                  ? "SIMULATED (manual; not live GPS)"
                  : "Unavailable"}</strong></div>
              <div><span>Recorded</span><strong>{formatDate(latestLocation?.recorded_at)}</strong></div>
              <div><span>Speed</span><strong>Not recorded</strong></div>
              <div><span>Trip ETA</span><strong>{formatDate(currentTrip?.estimated_arrival || currentShipment?.estimated_arrival)}</strong></div>
            </div>
            {currentTrip && (
              <p className="driver-profile-route">
                Current trip #{currentTrip.id}: {currentTrip.origin_latitude}, {currentTrip.origin_longitude}
                {" to "}{currentTrip.destination_latitude}, {currentTrip.destination_longitude}
                {currentShipment && <> · Shipment {currentShipment.tracking_number}: {currentShipment.pickup_location} to {currentShipment.delivery_location}</>}
              </p>
            )}
            <p className="driver-profile-note">
              DEVICE_GPS means a client-reported GPS source in FleetFlow, not verified physical hardware. Simulated locations are labeled separately.
            </p>
            <Suspense fallback={<p role="status">Loading map…</p>}>
              <VehicleLocationMap
                locations={driverLocations}
                trips={selectedTrips}
                vehicles={assignedVehicle ? [assignedVehicle] : []}
                drivers={selectedDriver ? [selectedDriver] : []}
                loading={loading}
                error=""
              />
            </Suspense>
          </section>

          <div className="driver-profile-history-grid">
            <section className="driver-profile-card panel">
              <header><Clock3 size={18} /><h2>Trip history</h2></header>
              {selectedTrips.length ? (
                <div className="driver-profile-list">
                  {selectedTrips.map((trip) => (
                    <article key={trip.id}>
                      <div><strong>Trip #{trip.id}</strong><span>{formatStatus(trip.status)}</span></div>
                      <p>Scheduled: {formatDate(trip.scheduled_at)}</p>
                      <p>ETA: {formatDate(trip.estimated_arrival)}</p>
                      <p>{trip.shipment_id
                        ? `Shipment #${trip.shipment_id}`
                        : "No shipment linked"}</p>
                    </article>
                  ))}
                </div>
              ) : <p className="driver-profile-empty">No trips recorded.</p>}
            </section>

            <section className="driver-profile-card panel">
              <header><PackageCheck size={18} /><h2>Assigned shipments</h2></header>
              {driverShipments.length ? (
                <div className="driver-profile-list">
                  {driverShipments.map((shipment) => (
                    <article key={shipment.id}>
                      <div><strong>{shipment.tracking_number}</strong><span>{formatStatus(shipment.status)}</span></div>
                      <p>Pickup: {shipment.pickup_location}</p>
                      <p>Delivery: {shipment.delivery_location}</p>
                      <p>ETA: {formatDate(shipment.estimated_arrival)}</p>
                    </article>
                  ))}
                </div>
              ) : <p className="driver-profile-empty">No shipments assigned.</p>}
            </section>
          </div>

          <section className="driver-profile-card panel">
            <header><BadgeCheck size={18} /><h2>Attendance</h2></header>
            {attendanceLoading ? <p role="status">Loading attendance…</p>
              : attendanceError ? <p className="driver-profile-error" role="alert">{attendanceError}</p>
              : attendance?.events?.length ? (
                <div className="driver-profile-list">
                  {attendance.events.map((event) => (
                    <article key={event.id}>
                      <div><strong>{formatStatus(event.status)}</strong><span>{formatDate(event.attendance_date)}</span></div>
                    </article>
                  ))}
                </div>
              ) : <p className="driver-profile-empty">No attendance events recorded.</p>}
          </section>
        </>
      )}

      {editOpen && draft && (
        <div className="driver-profile-modal-backdrop" role="presentation">
          <form className="driver-profile-edit-modal" onSubmit={saveDriver} role="dialog" aria-modal="true" aria-labelledby="driver-profile-edit-title">
            <header>
              <div><p className="eyebrow">Authorized profile management</p><h2 id="driver-profile-edit-title">Edit driver information</h2></div>
              <button type="button" className="driver-profile-icon-button" aria-label="Close edit form" onClick={() => setEditOpen(false)}><X size={19} /></button>
            </header>
            <label><span>Full name</span><input required minLength={2} maxLength={100} value={draft.full_name} onChange={(event) => setDraft((current) => ({ ...current, full_name: event.target.value }))} /></label>
            <label><span>Phone number</span><input value={draft.phone} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} /></label>
            <label><span>License number</span><input required minLength={3} maxLength={50} value={draft.license_number} onChange={(event) => setDraft((current) => ({ ...current, license_number: event.target.value }))} /></label>
            <label className="driver-profile-availability"><input type="checkbox" checked={draft.is_available} onChange={(event) => setDraft((current) => ({ ...current, is_available: event.target.checked }))} /><span>Driver available</span></label>
            <div className="driver-profile-modal-actions">
              <button type="button" className="secondary-button" onClick={() => setEditOpen(false)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

function ActivityIcon() {
  return <Shield size={18} />;
}

function ProfileField({ label, value }) {
  return <div><dt>{label}</dt><dd>{value ?? "Not available"}</dd></div>;
}

export default DriverProfile;
