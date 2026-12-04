import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  RefreshCcw,
  Search,
  Truck,
  Users,
} from "lucide-react";
import api from "./api";
import "./DriverAssignment.css";

function authHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatStatus(status) {
  return (status || "UNKNOWN").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function requestError(error, fallback) {
  if (error.response?.status === 401) return "Your session expired. Sign in again.";
  if (!error.response) return "Cannot reach the FleetFlow API. Check that the backend is running.";
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : fallback;
}

function hasActiveTrip(trips, vehicleId) {
  return trips.some((trip) => trip.vehicle_id === vehicleId && trip.status === "IN_PROGRESS");
}

function DriverAssignment({ user }) {
  const canManage = ["ADMIN", "FLEET_MANAGER", "DISPATCHER"].includes(user?.role);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [trips, setTrips] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [filters, setFilters] = useState({
    driver: "",
    vehicle: "",
    driverAvailability: "ALL",
    vehicleAvailability: "ALL",
    tripStatus: "ALL",
    shipmentStatus: "ALL",
  });
  const [tripDrafts, setTripDrafts] = useState({});
  const [vehicleDrafts, setVehicleDrafts] = useState({});
  const [shipmentDrafts, setShipmentDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      api.get("/drivers", { headers: authHeaders() }),
      api.get("/vehicles", { headers: authHeaders() }),
      api.get("/trips", { headers: authHeaders() }),
      api.get("/shipments", { headers: authHeaders() }),
    ]);
    const setters = [setDrivers, setVehicles, setTrips, setShipments];
    const labels = ["drivers", "vehicles", "trips", "shipments"];
    const failures = [];
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        setters[index](Array.isArray(result.value.data) ? result.value.data : []);
      } else {
        setters[index]([]);
        failures.push(requestError(result.reason, `Could not load ${labels[index]}.`));
      }
    });
    setError([...new Set(failures)].join(" "));
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadAssignments, 0);
    return () => window.clearTimeout(timer);
  }, [loadAssignments]);

  const driverById = useMemo(
    () => new Map(drivers.map((driver) => [driver.id, driver])),
    [drivers]
  );
  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles]
  );
  const shipmentById = useMemo(
    () => new Map(shipments.map((shipment) => [shipment.id, shipment])),
    [shipments]
  );

  const tripForDriver = useMemo(() => {
    const result = new Map();
    const sortedTrips = [...trips].sort((a, b) => {
      const priority = (trip) => trip.status === "IN_PROGRESS" ? 0 : 1;
      return priority(a) - priority(b) || Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
    });
    sortedTrips.filter((trip) => ["IN_PROGRESS", "SCHEDULED"].includes(trip.status)).forEach((trip) => {
      if (!result.has(trip.driver_id)) result.set(trip.driver_id, trip);
    });
    return result;
  }, [trips]);

  const filteredDrivers = useMemo(() => drivers.filter((driver) => {
    const vehicle = vehicles.find((item) => item.assigned_driver_id === driver.id);
    const driverTrips = trips.filter((item) => item.driver_id === driver.id);
    const driverShipments = shipments.filter((item) => item.assigned_driver_id === driver.id);
    const vehicleIsAvailable = Boolean(
      vehicle
      && !["IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"].includes(vehicle.status)
      && !hasActiveTrip(trips, vehicle.id)
    );
    if (!`${driver.full_name} ${driver.id}`.toLowerCase().includes(filters.driver.toLowerCase())) return false;
    if (filters.vehicle && !vehicle?.registration_number.toLowerCase().includes(filters.vehicle.toLowerCase())) return false;
    if (filters.driverAvailability === "AVAILABLE" && !driver.is_available) return false;
    if (filters.driverAvailability === "UNAVAILABLE" && driver.is_available) return false;
    if (filters.vehicleAvailability === "AVAILABLE" && !vehicleIsAvailable) return false;
    if (filters.vehicleAvailability === "UNAVAILABLE" && vehicleIsAvailable) return false;
    if (filters.vehicleAvailability === "UNASSIGNED" && vehicle) return false;
    if (filters.tripStatus !== "ALL" && (
      filters.tripStatus === "NO_TRIP"
        ? tripForDriver.has(driver.id)
        : !driverTrips.some((item) => item.status === filters.tripStatus)
    )) return false;
    if (filters.shipmentStatus !== "ALL" && (
      filters.shipmentStatus === "NO_SHIPMENT"
        ? driverShipments.length > 0
        : !driverShipments.some((item) => item.status === filters.shipmentStatus)
    )) return false;
    return true;
  }), [drivers, filters, shipments, tripForDriver, trips, vehicles]);

  const setFilter = (name, value) => {
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const changeTripDraft = (trip, field, value) => {
    setTripDrafts((current) => ({
      ...current,
      [trip.id]: { ...current[trip.id], [field]: value },
    }));
  };

  const saveTripAssignment = async (trip) => {
    const draft = tripDrafts[trip.id] || {};
    const driverId = Number(draft.driver_id ?? trip.driver_id);
    const vehicleId = Number(draft.vehicle_id ?? trip.vehicle_id);
    const shipmentValue = draft.shipment_id ?? (trip.shipment_id == null ? "" : String(trip.shipment_id));
    const payload = {
      driver_id: driverId,
      vehicle_id: vehicleId,
      shipment_id: shipmentValue === "" ? null : Number(shipmentValue),
    };
    setSavingKey(`trip-${trip.id}`);
    setError("");
    setNotice("");
    try {
      await api.patch(`/trips/${trip.id}/assignment`, payload, { headers: authHeaders() });
      setTripDrafts((current) => {
        const next = { ...current };
        delete next[trip.id];
        return next;
      });
      setNotice(`Trip #${trip.id} assignment updated.`);
      await loadAssignments();
    } catch (requestErrorValue) {
      setError(requestError(requestErrorValue, "Trip assignment could not be updated."));
    } finally {
      setSavingKey("");
    }
  };

  const saveVehicleAssignment = async (vehicle) => {
    const driverValue = vehicleDrafts[vehicle.id] ?? (
      vehicle.assigned_driver_id == null ? "" : String(vehicle.assigned_driver_id)
    );
    setSavingKey(`vehicle-${vehicle.id}`);
    setError("");
    setNotice("");
    try {
      await api.patch(
        `/vehicles/${vehicle.id}`,
        { assigned_driver_id: driverValue === "" ? null : Number(driverValue) },
        { headers: authHeaders() }
      );
      setVehicleDrafts((current) => {
        const next = { ...current };
        delete next[vehicle.id];
        return next;
      });
      setNotice(`Vehicle ${vehicle.registration_number} assignment updated.`);
      await loadAssignments();
    } catch (requestErrorValue) {
      setError(requestError(requestErrorValue, "Vehicle assignment could not be updated."));
    } finally {
      setSavingKey("");
    }
  };

  const saveShipmentAssignment = async (shipment) => {
    const vehicleValue = shipmentDrafts[shipment.id] ?? (
      shipment.assigned_vehicle_id == null ? "" : String(shipment.assigned_vehicle_id)
    );
    const vehicleId = vehicleValue === "" ? null : Number(vehicleValue);
    const vehicle = vehicles.find((item) => item.id === vehicleId);
    if (vehicleId != null && !vehicle?.assigned_driver_id) {
      setError("Select a vehicle that has a driver assigned before assigning the shipment.");
      return;
    }
    setSavingKey(`shipment-${shipment.id}`);
    setError("");
    setNotice("");
    try {
      await api.patch(
        `/shipments/${shipment.id}`,
        {
          assigned_vehicle_id: vehicleId,
          assigned_driver_id: vehicle?.assigned_driver_id ?? null,
        },
        { headers: authHeaders() }
      );
      setShipmentDrafts((current) => {
        const next = { ...current };
        delete next[shipment.id];
        return next;
      });
      setNotice(`Shipment ${shipment.tracking_number} assignment updated.`);
      await loadAssignments();
    } catch (requestErrorValue) {
      setError(requestError(requestErrorValue, "Shipment assignment could not be updated."));
    } finally {
      setSavingKey("");
    }
  };

  const visibleShipments = shipments.filter((shipment) => (
    filters.shipmentStatus === "ALL" || shipment.status === filters.shipmentStatus
  ) && (
    !filters.vehicle || (vehicleById.get(shipment.assigned_vehicle_id)?.registration_number || "")
      .toLowerCase().includes(filters.vehicle.toLowerCase())
  ) && (
    !filters.driver || (driverById.get(shipment.assigned_driver_id)?.full_name || "")
      .toLowerCase().includes(filters.driver.toLowerCase())
  ));

  const visibleVehicles = vehicles.filter((vehicle) => (
    (!filters.vehicle || vehicle.registration_number.toLowerCase().includes(filters.vehicle.toLowerCase()))
    && (!filters.driver || (driverById.get(vehicle.assigned_driver_id)?.full_name || "")
      .toLowerCase().includes(filters.driver.toLowerCase()))
    && (filters.vehicleAvailability === "ALL"
      || (filters.vehicleAvailability === "UNASSIGNED" && vehicle.assigned_driver_id == null)
      || (filters.vehicleAvailability === "AVAILABLE"
        && !hasActiveTrip(trips, vehicle.id)
        && !["IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"].includes(vehicle.status))
      || (filters.vehicleAvailability === "UNAVAILABLE"
        && (hasActiveTrip(trips, vehicle.id)
          || ["IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"].includes(vehicle.status))))
  ));
  const tripDraftIsDirty = (trip) => {
    const draft = tripDrafts[trip.id];
    return Boolean(draft) && (
      Number(draft.driver_id ?? trip.driver_id) !== trip.driver_id
      || Number(draft.vehicle_id ?? trip.vehicle_id) !== trip.vehicle_id
      || (draft.shipment_id ?? (trip.shipment_id == null ? "" : String(trip.shipment_id)))
        !== (trip.shipment_id == null ? "" : String(trip.shipment_id))
    );
  };
  const availableDrivers = drivers.filter((driver) => (
    driver.is_available
    && !vehicles.some((vehicle) => vehicle.assigned_driver_id === driver.id)
  ));

  return (
    <section className="assignment-page" aria-labelledby="assignment-title">
      <header className="assignment-header">
        <div>
          <p className="assignment-eyebrow">FLEET COORDINATION</p>
          <h1 id="assignment-title">Driver assignments</h1>
          <p>Review driver, vehicle, trip, and shipment allocations from FleetFlow records.</p>
        </div>
        <button className="assignment-refresh" onClick={loadAssignments} disabled={loading}>
          <RefreshCcw size={16} aria-hidden="true" />{loading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error && <p className="assignment-message assignment-error" role="alert">{error}</p>}
      {notice && <p className="assignment-message assignment-success" role="status">{notice}</p>}
      {!canManage && <p className="assignment-message">Read-only view: you can see only assignments linked to your driver account.</p>}

      <section className="assignment-filters" aria-label="Filter assignments">
        <label><span><Search size={14} /> Driver</span><input value={filters.driver} onChange={(event) => setFilter("driver", event.target.value)} placeholder="Driver name or ID" /></label>
        <label><span><Truck size={14} /> Vehicle</span><input value={filters.vehicle} onChange={(event) => setFilter("vehicle", event.target.value)} placeholder="Registration" /></label>
        <label><span>Driver availability</span><select value={filters.driverAvailability} onChange={(event) => setFilter("driverAvailability", event.target.value)}><option value="ALL">All</option><option value="AVAILABLE">Available</option><option value="UNAVAILABLE">Unavailable</option></select></label>
        <label><span>Vehicle availability</span><select value={filters.vehicleAvailability} onChange={(event) => setFilter("vehicleAvailability", event.target.value)}><option value="ALL">All</option><option value="AVAILABLE">Available</option><option value="UNAVAILABLE">Unavailable</option><option value="UNASSIGNED">No vehicle assigned</option></select></label>
        <label><span>Trip status</span><select value={filters.tripStatus} onChange={(event) => setFilter("tripStatus", event.target.value)}><option value="ALL">All</option><option value="IN_PROGRESS">In progress</option><option value="SCHEDULED">Scheduled</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option><option value="NO_TRIP">No trip</option></select></label>
        <label><span>Shipment status</span><select value={filters.shipmentStatus} onChange={(event) => setFilter("shipmentStatus", event.target.value)}><option value="ALL">All</option><option value="CREATED">Created</option><option value="ASSIGNED">Assigned</option><option value="IN_TRANSIT">In transit</option><option value="DELAYED">Delayed</option><option value="DELIVERED">Delivered</option><option value="CANCELLED">Cancelled</option><option value="NO_SHIPMENT">No shipment</option></select></label>
      </section>

      <article className="assignment-panel">
        <div className="assignment-panel-heading">
          <div><h2><Users size={18} /> Driver roster</h2><p>All driver records visible to your role and their associated work</p></div>
          <span>{filteredDrivers.length} drivers</span>
        </div>
        {loading ? <p className="assignment-empty" role="status">Loading assignment records…</p> : filteredDrivers.length === 0 ? (
          <p className="assignment-empty" role="status">No drivers match the selected filters.</p>
        ) : (
          <div className="assignment-card-list">
            {filteredDrivers.map((driver) => {
              const vehicle = vehicles.find((item) => item.assigned_driver_id === driver.id);
              const trip = tripForDriver.get(driver.id);
              const shipment = trip?.shipment_id ? shipmentById.get(trip.shipment_id) : null;
              const occupied = Boolean(vehicle && hasActiveTrip(trips, vehicle.id));
              const vehicleAvailable = Boolean(
                vehicle
                && !occupied
                && !["IN_USE", "MAINTENANCE", "UNDER_MAINTENANCE"].includes(vehicle.status)
              );
              const draft = trip ? tripDrafts[trip.id] || {} : {};
              return (
                <article className="assignment-driver-card" key={driver.id}>
                  <div className="assignment-driver-summary">
                    <div className="assignment-driver-avatar">{driver.full_name.slice(0, 1).toUpperCase()}</div>
                    <div className="assignment-driver-name"><h3>{driver.full_name}</h3><span>Driver #{driver.id}</span></div>
                    <span className={`assignment-pill ${driver.is_available ? "available" : "unavailable"}`}>
                      {driver.is_available ? "Available" : "Unavailable"}
                    </span>
                  </div>
                  <div className="assignment-details">
                    <div><span>Assigned vehicle</span><strong>{vehicle?.registration_number || "Unassigned"}</strong></div>
                    <div><span>Vehicle availability</span><strong>{vehicle ? (vehicleAvailable ? "Available" : occupied ? "On active trip" : formatStatus(vehicle.status)) : "No vehicle"}</strong></div>
                    <div><span>Current trip</span><strong>{trip ? `Trip #${trip.id} · ${formatStatus(trip.status)}` : "No trip"}</strong></div>
                    <div><span>Shipment</span><strong>{shipment ? `${shipment.tracking_number} · ${formatStatus(shipment.status)}` : "No linked shipment"}</strong></div>
                    <div><span>Pickup</span><strong>{shipment?.pickup_location || (trip ? `${trip.origin_latitude.toFixed(4)}, ${trip.origin_longitude.toFixed(4)}` : "—")}</strong></div>
                    <div><span>Delivery</span><strong>{shipment?.delivery_location || (trip ? `${trip.destination_latitude.toFixed(4)}, ${trip.destination_longitude.toFixed(4)}` : "—")}</strong></div>
                    <div><span>Trip start / schedule</span><strong>{trip ? formatDate(trip.started_at || trip.scheduled_at) : "—"}</strong></div>
                    <div><span>Assignment status</span><strong>{trip ? formatStatus(trip.status) : vehicle ? "Vehicle linked" : "Unassigned"}</strong></div>
                  </div>
                  {canManage && trip?.status === "SCHEDULED" && (
                    <div className="assignment-trip-editor">
                      <label><span>Driver</span>
                        <select value={draft.driver_id ?? String(trip.driver_id)} onChange={(event) => changeTripDraft(trip, "driver_id", event.target.value)}>
                          {drivers.map((option) => (
                            <option key={option.id} value={option.id} disabled={!option.is_available && option.id !== trip.driver_id}>
                              {option.full_name} · #{option.id} · {option.is_available ? "Available" : "Unavailable"}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label><span>Vehicle</span>
                        <select value={draft.vehicle_id ?? String(trip.vehicle_id)} onChange={(event) => changeTripDraft(trip, "vehicle_id", event.target.value)}>
                          {vehicles.map((option) => {
                            const unavailable = option.status === "IN_USE"
                              || ["MAINTENANCE", "UNDER_MAINTENANCE"].includes(option.status)
                              || hasActiveTrip(trips, option.id)
                              || (option.assigned_driver_id != null
                                && option.assigned_driver_id !== Number(draft.driver_id ?? trip.driver_id));
                            return <option key={option.id} value={option.id} disabled={unavailable && option.id !== trip.vehicle_id}>{option.registration_number} · {formatStatus(option.status)}</option>;
                          })}
                        </select>
                      </label>
                      <label><span>Shipment</span>
                        <select value={draft.shipment_id ?? (trip.shipment_id == null ? "" : String(trip.shipment_id))} onChange={(event) => changeTripDraft(trip, "shipment_id", event.target.value)}>
                          <option value="">No shipment</option>
                          {shipments.filter((item) => !["DELIVERED", "CANCELLED"].includes(item.status) || item.id === trip.shipment_id).map((item) => (
                            <option key={item.id} value={item.id}>{item.tracking_number} · {formatStatus(item.status)}</option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="assignment-primary"
                        onClick={() => saveTripAssignment(trip)}
                        disabled={savingKey === `trip-${trip.id}` || !tripDraftIsDirty(trip)}
                      >
                        {savingKey === `trip-${trip.id}` ? "Saving…" : "Save trip assignment"}
                      </button>
                    </div>
                  )}
                  {canManage && trip && trip.status !== "SCHEDULED" && (
                    <p className="assignment-locked-note">Trip assignments are locked once a trip starts or is completed/cancelled.</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </article>

      {canManage && (
        <>
          <article className="assignment-panel">
            <div className="assignment-panel-heading">
              <div><h2><Truck size={18} /> Vehicle and driver links</h2><p>Assign or safely unassign drivers from vehicles</p></div>
              <span>{vehicles.length} vehicles</span>
            </div>
            {visibleVehicles.length === 0 ? <p className="assignment-empty">{vehicles.length ? "No vehicles match the selected filters." : "No vehicles are registered."}</p> : (
              <div className="assignment-table-wrap"><table className="assignment-table">
                <thead><tr><th>Vehicle</th><th>Status</th><th>Assigned driver</th><th>Availability</th><th>Action</th></tr></thead>
                <tbody>{visibleVehicles.map((vehicle) => {
                  const draftValue = vehicleDrafts[vehicle.id] ?? (
                    vehicle.assigned_driver_id == null ? "" : String(vehicle.assigned_driver_id)
                  );
                  const activeTrip = hasActiveTrip(trips, vehicle.id);
                  return (
                    <tr key={vehicle.id}>
                      <td><strong>{vehicle.registration_number}</strong><small>{vehicle.vehicle_type}</small></td>
                      <td>{formatStatus(vehicle.status)}</td>
                      <td><select value={draftValue} onChange={(event) => setVehicleDrafts((current) => ({ ...current, [vehicle.id]: event.target.value }))} disabled={activeTrip || vehicle.status === "IN_USE"}>
                        <option value="">Unassigned</option>
                        {drivers.map((driver) => {
                          const usedElsewhere = vehicles.some((item) => item.id !== vehicle.id && item.assigned_driver_id === driver.id);
                          return <option key={driver.id} value={driver.id} disabled={(!driver.is_available || usedElsewhere) && driver.id !== vehicle.assigned_driver_id}>{driver.full_name} · {driver.is_available ? "Available" : "Unavailable"}</option>;
                        })}
                      </select></td>
                      <td>{activeTrip ? "Occupied by active trip" : ["MAINTENANCE", "UNDER_MAINTENANCE"].includes(vehicle.status) ? "Under maintenance" : vehicle.status === "IN_USE" ? "In use" : "Available"}</td>
                      <td><button className="assignment-secondary" onClick={() => saveVehicleAssignment(vehicle)} disabled={savingKey === `vehicle-${vehicle.id}` || activeTrip || vehicle.status === "IN_USE"}>{savingKey === `vehicle-${vehicle.id}` ? "Saving…" : "Save link"}</button></td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
            {drivers.length > 0 && availableDrivers.length > 0 && (
              <p className="assignment-help">{availableDrivers.length} currently available unassigned drivers can be linked. Existing scheduled or active trip conflicts are rejected by the API.</p>
            )}
          </article>

          <article className="assignment-panel">
            <div className="assignment-panel-heading">
              <div><h2><ClipboardList size={18} /> Shipment assignments</h2><p>Assign a shipment to a vehicle already linked to a driver</p></div>
              <span>{visibleShipments.length} shipments</span>
            </div>
            {visibleShipments.length === 0 ? <p className="assignment-empty">No shipments match the selected filters.</p> : (
              <div className="assignment-table-wrap"><table className="assignment-table">
                <thead><tr><th>Shipment</th><th>Pickup → Delivery</th><th>Status</th><th>Vehicle / driver</th><th>Action</th></tr></thead>
                <tbody>{visibleShipments.map((shipment) => {
                  const vehicleValue = shipmentDrafts[shipment.id] ?? (
                    shipment.assigned_vehicle_id == null ? "" : String(shipment.assigned_vehicle_id)
                  );
                  const assignedVehicle = vehicleById.get(shipment.assigned_vehicle_id);
                  const assignedDriver = driverById.get(shipment.assigned_driver_id);
                  const linkedTrip = trips.find((trip) => trip.shipment_id === shipment.id);
                  const locked = ["DELIVERED", "CANCELLED"].includes(shipment.status) || Boolean(linkedTrip);
                  return (
                    <tr key={shipment.id}>
                      <td><strong>{shipment.tracking_number}</strong></td>
                      <td>{shipment.pickup_location} → {shipment.delivery_location}</td>
                      <td>{formatStatus(shipment.status)}</td>
                      <td>{assignedVehicle && assignedDriver ? `${assignedVehicle.registration_number} · ${assignedDriver.full_name}` : "Unassigned"}</td>
                      <td className="assignment-shipment-action">
                        <select value={vehicleValue} onChange={(event) => setShipmentDrafts((current) => ({ ...current, [shipment.id]: event.target.value }))} disabled={locked}>
                          <option value="">Unassigned</option>
                          {vehicles.filter((vehicle) => vehicle.assigned_driver_id).map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration_number} · {driverById.get(vehicle.assigned_driver_id)?.full_name}</option>)}
                        </select>
                        <button className="assignment-secondary" onClick={() => saveShipmentAssignment(shipment)} disabled={locked || savingKey === `shipment-${shipment.id}`}>{savingKey === `shipment-${shipment.id}` ? "Saving…" : "Save"}</button>
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
            <p className="assignment-help">Shipments linked to a trip are managed from that scheduled trip above. Completed and cancelled shipments cannot be reassigned.</p>
          </article>
        </>
      )}
    </section>
  );
}

export default DriverAssignment;
