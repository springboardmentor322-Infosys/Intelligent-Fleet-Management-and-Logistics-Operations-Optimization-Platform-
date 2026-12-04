import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { MapPin, PackageCheck, RefreshCcw, Route, Truck } from "lucide-react";
import api from "./api";

const VehicleLocationMap = lazy(() => import("./VehicleLocationMap"));

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const OSM_EMBED_URL = import.meta.env.VITE_OSM_EMBED_URL
  || "https://www.openstreetmap.org/export/embed.html";
const SHIPMENT_STATUSES = [
  "CREATED",
  "ASSIGNED",
  "IN_TRANSIT",
  "DELAYED",
  "DELIVERED",
  "CANCELLED",
];

function getAuthHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function mapLink(latitude, longitude) {
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(latitude)}&mlon=${encodeURIComponent(longitude)}#map=12/${encodeURIComponent(latitude)}/${encodeURIComponent(longitude)}`;
}

function mapEmbedLink(points) {
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const latitudePadding = Math.max((Math.max(...latitudes) - Math.min(...latitudes)) * 0.2, 0.01);
  const longitudePadding = Math.max((Math.max(...longitudes) - Math.min(...longitudes)) * 0.2, 0.01);
  const bounds = [
    Math.min(...longitudes) - longitudePadding,
    Math.min(...latitudes) - latitudePadding,
    Math.max(...longitudes) + longitudePadding,
    Math.max(...latitudes) + latitudePadding,
  ];
  const url = new URL(OSM_EMBED_URL);
  url.searchParams.set("bbox", bounds.join(","));
  url.searchParams.set("layer", "mapnik");
  url.searchParams.set("marker", `${points[0].latitude},${points[0].longitude}`);
  return url.toString();
}

function routeLink(trip) {
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(`${trip.origin_latitude},${trip.origin_longitude};${trip.destination_latitude},${trip.destination_longitude}`)}`;
}

function RoutePreview({ trip }) {
  const points = useMemo(() => {
    try {
      const geometry = JSON.parse(trip.route_geometry);
      if (geometry?.type !== "LineString" || !Array.isArray(geometry.coordinates)) {
        return [];
      }
      const coordinates = geometry.coordinates.filter((point) =>
        Array.isArray(point)
        && point.length >= 2
        && Number.isFinite(point[0])
        && Number.isFinite(point[1])
      );
      if (coordinates.length < 2) return [];
      const longitudes = coordinates.map(([longitude]) => longitude);
      const latitudes = coordinates.map(([, latitude]) => latitude);
      const minLongitude = Math.min(...longitudes);
      const maxLongitude = Math.max(...longitudes);
      const minLatitude = Math.min(...latitudes);
      const maxLatitude = Math.max(...latitudes);
      const longitudeRange = maxLongitude - minLongitude || 1;
      const latitudeRange = maxLatitude - minLatitude || 1;
      return coordinates.map(([longitude, latitude]) => ({
        x: 20 + ((longitude - minLongitude) / longitudeRange) * 360,
        y: 20 + ((maxLatitude - latitude) / latitudeRange) * 120,
      }));
    } catch {
      return [];
    }
  }, [trip.route_geometry]);

  if (points.length < 2) return null;
  const routePath = points.map((point, index) =>
    `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
  ).join(" ");

  return (
    <div className="route-preview">
      <svg viewBox="0 0 400 160" role="img" aria-label={`Routing provider geometry for trip ${trip.id}`}>
        <path d={routePath} />
        <circle cx={points[0].x} cy={points[0].y} r="7" className="route-origin-marker" />
        <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="7" className="route-destination-marker" />
      </svg>
      <span>Provider route geometry preview · not to scale</span>
    </div>
  );
}

function OperationsSection({ section, user, drivers, vehicles }) {
  const isDriver = user?.role === "DRIVER";
  const [shipments, setShipments] = useState([]);
  const [trips, setTrips] = useState([]);
  const [locations, setLocations] = useState([]);
  const [history, setHistory] = useState({});
  const [locationHistory, setLocationHistory] = useState({});
  const [shipmentDraft, setShipmentDraft] = useState({
    tracking_number: "",
    pickup_location: "",
    delivery_location: "",
    pickup_latitude: "",
    pickup_longitude: "",
    delivery_latitude: "",
    delivery_longitude: "",
  });
  const [tripDraft, setTripDraft] = useState({
    shipment_id: "",
    vehicle_id: "",
    driver_id: "",
    origin_latitude: "",
    origin_longitude: "",
    destination_latitude: "",
    destination_longitude: "",
    scheduled_at: "",
    route_preference: "fastest",
  });
  const [locationDrafts, setLocationDrafts] = useState({});
  const [deliveryNoteDrafts, setDeliveryNoteDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [notice, setNotice] = useState("");
  const [liveState, setLiveState] = useState("Connecting to live updates…");
  const [now, setNow] = useState(0);

  const loadOperations = useCallback(async () => {
    setLoading(true);
    try {
      const [shipmentResult, tripResult, locationResult] = await Promise.allSettled([
        api.get("/shipments", { headers: getAuthHeaders() }),
        api.get("/trips", { headers: getAuthHeaders() }),
        api.get("/locations/latest", { headers: getAuthHeaders() }),
      ]);
      const errors = [];
      const messageFor = (requestError, fallback) => {
        if (requestError.response?.status === 401) {
          return "Your session is missing or expired. Sign in again to load this data.";
        }
        if (!requestError.response) {
          return "Cannot reach the FleetFlow API. Check that the backend is running.";
        }
        const detail = requestError.response.data?.detail;
        return typeof detail === "string" ? detail : fallback;
      };

      if (shipmentResult.status === "fulfilled") {
        setShipments(shipmentResult.value.data);
      } else {
        errors.push(messageFor(shipmentResult.reason, "Unable to load shipments."));
      }
      if (tripResult.status === "fulfilled") {
        setTrips(tripResult.value.data);
      } else {
        errors.push(messageFor(tripResult.reason, "Unable to load trips."));
      }
      if (locationResult.status === "fulfilled") {
        setLocations(locationResult.value.data);
        setLocationError("");
      } else {
        const message = messageFor(
          locationResult.reason,
          "Unable to load saved vehicle locations."
        );
        setLocations([]);
        setLocationError(message);
        errors.push(message);
      }
      setError([...new Set(errors)].join(" "));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadOperations, 0);
    return () => window.clearTimeout(timer);
  }, [loadOperations]);

  useEffect(() => {
    let interval;
    const timer = window.setTimeout(() => {
      setNow(Date.now());
      interval = window.setInterval(() => setNow(Date.now()), 60000);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    let reconnectDelay = 1000;

    const connect = async () => {
      try {
        const { data } = await api.post("/auth/ws-ticket", {}, {
          headers: getAuthHeaders(),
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
            if (event.type !== "connected") {
              setNotice(`Live update received: ${event.type.replaceAll(".", " ")}.`);
              loadOperations();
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
  }, [loadOperations]);

  const visibleTrips = useMemo(() => trips, [trips]);

  const runAction = async (action, successMessage) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      await loadOperations();
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "The operation could not be completed.");
    } finally {
      setSaving(false);
    }
  };

  const submitShipment = async (event) => {
    event.preventDefault();
    const payload = { ...shipmentDraft };
    for (const field of [
      "pickup_latitude",
      "pickup_longitude",
      "delivery_latitude",
      "delivery_longitude",
    ]) {
      payload[field] = payload[field] === "" ? null : Number(payload[field]);
    }
    await runAction(
      () => api.post("/shipments", payload, { headers: getAuthHeaders() }),
      "Shipment created."
    );
    setShipmentDraft({
      tracking_number: "",
      pickup_location: "",
      delivery_location: "",
      pickup_latitude: "",
      pickup_longitude: "",
      delivery_latitude: "",
      delivery_longitude: "",
    });
  };

  const updateShipment = (shipment, changes, message) => runAction(
    () => api.patch(`/shipments/${shipment.id}`, changes, { headers: getAuthHeaders() }),
    message
  );

  const assignShipment = (shipment, event) => {
    if (!event.target.value) {
      updateShipment(
        shipment,
        { assigned_vehicle_id: null, assigned_driver_id: null },
        "Shipment unassigned."
      );
      return;
    }
    const vehicleId = Number(event.target.value);
    const vehicle = vehicles.find((item) => item.id === vehicleId);
    if (!vehicle?.assigned_driver_id) {
      setError("Choose a vehicle with an assigned driver before assigning this shipment.");
      return;
    }
    updateShipment(
      shipment,
      {
        assigned_vehicle_id: vehicle.id,
        assigned_driver_id: vehicle.assigned_driver_id,
      },
      "Shipment assignment saved."
    );
  };

  const loadHistory = async (shipmentId) => {
    try {
      const { data } = await api.get(`/shipments/${shipmentId}/history`, {
        headers: getAuthHeaders(),
      });
      setHistory((current) => ({ ...current, [shipmentId]: data }));
      setError("");
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Unable to load shipment history.");
    }
  };

  const loadLocationHistory = async (tripId) => {
    try {
      const { data } = await api.get(`/trips/${tripId}/locations`, {
        headers: getAuthHeaders(),
      });
      setLocationHistory((current) => ({ ...current, [tripId]: data }));
      setError("");
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Unable to load location history.");
    }
  };

  const fillTripFromShipment = (event) => {
    const shipment = shipments.find((item) => item.id === Number(event.target.value));
    setTripDraft((current) => ({
      ...current,
      shipment_id: event.target.value,
      origin_latitude: shipment?.pickup_latitude ?? current.origin_latitude,
      origin_longitude: shipment?.pickup_longitude ?? current.origin_longitude,
      destination_latitude: shipment?.delivery_latitude ?? current.destination_latitude,
      destination_longitude: shipment?.delivery_longitude ?? current.destination_longitude,
    }));
  };

  const submitTrip = async (event) => {
    event.preventDefault();
    const payload = {
      ...tripDraft,
      shipment_id: tripDraft.shipment_id ? Number(tripDraft.shipment_id) : null,
      vehicle_id: Number(tripDraft.vehicle_id),
      driver_id: Number(tripDraft.driver_id),
      scheduled_at: new Date(tripDraft.scheduled_at).toISOString(),
      origin_latitude: Number(tripDraft.origin_latitude),
      origin_longitude: Number(tripDraft.origin_longitude),
      destination_latitude: Number(tripDraft.destination_latitude),
      destination_longitude: Number(tripDraft.destination_longitude),
    };
    await runAction(
      () => api.post("/trips", payload, { headers: getAuthHeaders() }),
      "Trip scheduled and route calculated."
    );
    setTripDraft({
      shipment_id: "",
      vehicle_id: "",
      driver_id: "",
      origin_latitude: "",
      origin_longitude: "",
      destination_latitude: "",
      destination_longitude: "",
      scheduled_at: "",
      route_preference: "fastest",
    });
  };

  const updateTripStatus = (trip, status) => runAction(
    () => api.patch(`/trips/${trip.id}/status`, { status }, { headers: getAuthHeaders() }),
    `Trip status updated to ${status}.`
  );

  const recalculateRoute = (trip, route_preference) => runAction(
    () => api.post(
      `/trips/${trip.id}/route`,
      { route_preference },
      { headers: getAuthHeaders() }
    ),
    "Route recalculated using the routing provider."
  );

  const sendBrowserLocation = (trip) => {
    if (!navigator.geolocation) {
      setError("This browser does not support device geolocation.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        runAction(
          () => api.post(
            `/trips/${trip.id}/locations`,
            {
              latitude: coords.latitude,
              longitude: coords.longitude,
              source: "GPS",
            },
            { headers: getAuthHeaders() }
          ),
          "Device GPS location sent."
        );
      },
      (locationError) => {
        setError(`Device location was not shared: ${locationError.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const sendSimulatedLocation = (trip) => {
    const draft = locationDrafts[trip.id] || {};
    const latitude = Number(draft.latitude);
    const longitude = Number(draft.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setError("Enter valid coordinates for the clearly labelled simulated location.");
      return;
    }
    runAction(
      () => api.post(
        `/trips/${trip.id}/locations`,
        { latitude, longitude, source: "SIMULATED" },
        { headers: getAuthHeaders() }
      ),
      "Simulated location saved and labelled."
    );
  };

  const shipmentPage = section === "shipments";
  const title = shipmentPage ? "Shipment tracking" : "Trips & route planning";

  return (
    <section className="page-panel operations-panel">
      <div className="section-header">
        <div>
          <p className="eyebrow">Milestone 2 operations</p>
          <h2>{title}</h2>
          <p>Route distance and duration are provider estimates; live traffic is not included.</p>
        </div>
        <button className="secondary-button" onClick={loadOperations} disabled={loading}>
          <RefreshCcw size={16} /> Refresh
        </button>
      </div>

      <p className="operations-live-state" role="status">{liveState}</p>
      {error && <p className="api-message error-message" role="alert">{error}</p>}
      {notice && <p className="api-message success-message" role="status">{notice}</p>}

      {!shipmentPage && (
        <Suspense fallback={<p className="api-message" role="status">Loading interactive map…</p>}>
          <VehicleLocationMap
            locations={locations}
            trips={trips}
            vehicles={vehicles}
            drivers={drivers}
            loading={loading}
            error={locationError}
          />
        </Suspense>
      )}

      {shipmentPage ? (
        <>
          {!isDriver && (
            <form className="page-form operations-form" onSubmit={submitShipment}>
              <h3>Create shipment</h3>
              <div className="form-grid">
                <label><span>Tracking number</span><input required value={shipmentDraft.tracking_number} onChange={(event) => setShipmentDraft({ ...shipmentDraft, tracking_number: event.target.value })} /></label>
                <label><span>Pickup location</span><input required value={shipmentDraft.pickup_location} onChange={(event) => setShipmentDraft({ ...shipmentDraft, pickup_location: event.target.value })} /></label>
                <label><span>Delivery location</span><input required value={shipmentDraft.delivery_location} onChange={(event) => setShipmentDraft({ ...shipmentDraft, delivery_location: event.target.value })} /></label>
                <label><span>Pickup latitude (optional)</span><input type="number" step="any" min="-90" max="90" value={shipmentDraft.pickup_latitude} onChange={(event) => setShipmentDraft({ ...shipmentDraft, pickup_latitude: event.target.value })} /></label>
                <label><span>Pickup longitude (optional)</span><input type="number" step="any" min="-180" max="180" value={shipmentDraft.pickup_longitude} onChange={(event) => setShipmentDraft({ ...shipmentDraft, pickup_longitude: event.target.value })} /></label>
                <label><span>Delivery latitude (optional)</span><input type="number" step="any" min="-90" max="90" value={shipmentDraft.delivery_latitude} onChange={(event) => setShipmentDraft({ ...shipmentDraft, delivery_latitude: event.target.value })} /></label>
                <label><span>Delivery longitude (optional)</span><input type="number" step="any" min="-180" max="180" value={shipmentDraft.delivery_longitude} onChange={(event) => setShipmentDraft({ ...shipmentDraft, delivery_longitude: event.target.value })} /></label>
              </div>
              <div className="form-actions">
                <button className="primary-button" disabled={saving}>{saving ? "Saving…" : "Create shipment"}</button>
              </div>
            </form>
          )}

          <div className="operations-list">
            {loading ? <p role="status">Loading shipments…</p> : shipments.length === 0 ? <p className="empty-state">No shipments yet.</p> : shipments.map((shipment) => {
              const shipmentTrip = trips.find((trip) => trip.shipment_id === shipment.id);
              const assignedVehicle = vehicles.find((vehicle) => vehicle.id === shipment.assigned_vehicle_id);
              const assignedDriver = drivers.find((driver) => driver.id === shipment.assigned_driver_id);
              const latestVehicleLocation = locations
                .filter((location) => location.vehicle_id === shipment.assigned_vehicle_id)
                .sort((left, right) => Date.parse(right.recorded_at) - Date.parse(left.recorded_at))[0];
              return (
              <article className="operation-card" key={shipment.id}>
                <div className="operation-card-heading">
                  <span className="operation-icon"><PackageCheck size={20} /></span>
                  <div><h3>{shipment.tracking_number}</h3><p>{shipment.status.replaceAll("_", " ")}</p></div>
                  <span className="operation-spacer" />
                  <button className="table-button" onClick={() => loadHistory(shipment.id)}>History</button>
                </div>
                <p><strong>Pickup:</strong> {shipment.pickup_location} · <strong>Delivery:</strong> {shipment.delivery_location}</p>
                <p><strong>ETA:</strong> {formatDate(shipment.estimated_arrival)} · <strong>Last changed:</strong> {formatDate(shipment.updated_at)}</p>
                {shipment.delivery_notes && <p><strong>Delivery notes:</strong> {shipment.delivery_notes}</p>}
                {shipment.assigned_vehicle_id && <p><strong>Assignment:</strong> {assignedVehicle?.registration_number || `vehicle #${shipment.assigned_vehicle_id}`} · {assignedDriver?.full_name || `driver #${shipment.assigned_driver_id}`}</p>}
                <p><strong>Trip:</strong> {shipmentTrip ? `#${shipmentTrip.id} · ${shipmentTrip.status.replaceAll("_", " ")}` : "No trip linked"}</p>
                <p><strong>Current vehicle location:</strong> {latestVehicleLocation
                  ? `${latestVehicleLocation.latitude.toFixed(5)}, ${latestVehicleLocation.longitude.toFixed(5)} · ${latestVehicleLocation.source === "SIMULATED" ? "SIMULATED LOCATION" : "DEVICE_GPS (client-reported)"} · ${formatDate(latestVehicleLocation.recorded_at)}`
                  : "LOCATION UNAVAILABLE"}</p>
                {shipmentTrip && <p><strong>Route:</strong> {shipmentTrip.route_geometry
                  ? "Saved route geometry available"
                  : `Trip endpoints ${shipmentTrip.origin_latitude}, ${shipmentTrip.origin_longitude} to ${shipmentTrip.destination_latitude}, ${shipmentTrip.destination_longitude}`}</p>}
                {shipment.estimated_arrival
                  && !["DELIVERED", "CANCELLED"].includes(shipment.status)
                  && new Date(shipment.estimated_arrival).getTime() < now
                  && <p className="location-stale" role="status">Estimated arrival time has passed. Review the shipment for a possible delay; no live traffic prediction is available.</p>}

                {!isDriver && !["DELIVERED", "CANCELLED"].includes(shipment.status) && (
                  <div className="operation-actions">
                    <label><span>Delivery notes</span>
                      <input
                        maxLength={1000}
                        value={deliveryNoteDrafts[shipment.id] ?? shipment.delivery_notes ?? ""}
                        onChange={(event) => setDeliveryNoteDrafts((current) => ({
                          ...current,
                          [shipment.id]: event.target.value,
                        }))}
                      />
                      <button className="table-button" onClick={() => updateShipment(
                        shipment,
                        { delivery_notes: deliveryNoteDrafts[shipment.id] ?? shipment.delivery_notes ?? "" },
                        "Delivery notes saved."
                      )}>Save notes</button>
                    </label>
                    <label><span>Assign vehicle (must have a linked driver)</span>
                      <select value={shipment.assigned_vehicle_id ?? ""} onChange={(event) => assignShipment(shipment, event)}>
                        <option value="">{shipment.assigned_vehicle_id ? "Unassign shipment" : "Select vehicle"}</option>
                        {vehicles.filter((vehicle) => vehicle.assigned_driver_id).map((vehicle) => (
                          <option value={vehicle.id} key={vehicle.id}>{vehicle.registration_number}</option>
                        ))}
                      </select>
                    </label>
                    <label><span>Update status</span>
                      <select value={shipment.status} onChange={(event) => updateShipment(shipment, { status: event.target.value }, "Shipment status updated.")}>
                        {SHIPMENT_STATUSES.filter((value) => (
                          value === shipment.status || {
                            CREATED: ["ASSIGNED", "CANCELLED"],
                            ASSIGNED: ["CREATED", "IN_TRANSIT", "CANCELLED"],
                            IN_TRANSIT: ["DELAYED", "DELIVERED", "CANCELLED"],
                            DELAYED: ["IN_TRANSIT", "DELIVERED", "CANCELLED"],
                          }[shipment.status]?.includes(value)
                        )).map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}
                      </select>
                    </label>
                  </div>
                )}
                {isDriver && !["DELIVERED", "CANCELLED"].includes(shipment.status) && (
                  <label className="operation-status-control"><span>Report delivery status</span>
                    <select value={shipment.status} onChange={(event) => updateShipment(shipment, { status: event.target.value }, "Shipment status updated.")}>
                      {[shipment.status, "IN_TRANSIT", "DELAYED", "DELIVERED"].filter((value, index, values) => values.indexOf(value) === index).map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}
                    </select>
                  </label>
                )}
                {shipment.pickup_latitude != null && shipment.pickup_longitude != null && (
                  <>
                    <iframe
                      className="operation-map"
                      title={`OpenStreetMap shipment locations for ${shipment.tracking_number}`}
                      src={mapEmbedLink([
                        { latitude: shipment.pickup_latitude, longitude: shipment.pickup_longitude },
                        ...(shipment.delivery_latitude != null && shipment.delivery_longitude != null
                          ? [{ latitude: shipment.delivery_latitude, longitude: shipment.delivery_longitude }]
                          : []),
                      ])}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <a href={mapLink(shipment.pickup_latitude, shipment.pickup_longitude)} target="_blank" rel="noreferrer">View pickup on OpenStreetMap</a>
                    {shipment.delivery_latitude != null && shipment.delivery_longitude != null && (
                      <a href={mapLink(shipment.delivery_latitude, shipment.delivery_longitude)} target="_blank" rel="noreferrer">View delivery on OpenStreetMap</a>
                    )}
                  </>
                )}
                {history[shipment.id] && <ol className="shipment-history">{history[shipment.id].map((item) => <li key={item.id}>{item.status} · {formatDate(item.created_at)}{item.notes ? ` · ${item.notes}` : ""}</li>)}</ol>}
              </article>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {!isDriver && (
            <form className="page-form operations-form" onSubmit={submitTrip}>
              <h3>Schedule a trip</h3>
              <div className="form-grid">
                <label><span>Shipment (optional)</span>
                  <select value={tripDraft.shipment_id} onChange={fillTripFromShipment}>
                    <option value="">No linked shipment</option>
                    {shipments.filter((item) => !["DELIVERED", "CANCELLED"].includes(item.status)).map((item) => <option value={item.id} key={item.id}>{item.tracking_number}</option>)}
                  </select>
                </label>
                <label><span>Vehicle</span><select required value={tripDraft.vehicle_id} onChange={(event) => setTripDraft({ ...tripDraft, vehicle_id: event.target.value })}><option value="">Select vehicle</option>{vehicles.filter((item) => !["MAINTENANCE", "UNDER_MAINTENANCE"].includes(item.status)).map((item) => <option value={item.id} key={item.id}>{item.registration_number}</option>)}</select></label>
                <label><span>Driver</span><select required value={tripDraft.driver_id} onChange={(event) => setTripDraft({ ...tripDraft, driver_id: event.target.value })}><option value="">Select driver</option>{drivers.filter((item) => item.is_available).map((item) => <option value={item.id} key={item.id}>{item.full_name}</option>)}</select></label>
                <label><span>Scheduled date & time</span><input type="datetime-local" required value={tripDraft.scheduled_at} onChange={(event) => setTripDraft({ ...tripDraft, scheduled_at: event.target.value })} /></label>
                <label><span>Origin latitude</span><input type="number" step="any" min="-90" max="90" required value={tripDraft.origin_latitude} onChange={(event) => setTripDraft({ ...tripDraft, origin_latitude: event.target.value })} /></label>
                <label><span>Origin longitude</span><input type="number" step="any" min="-180" max="180" required value={tripDraft.origin_longitude} onChange={(event) => setTripDraft({ ...tripDraft, origin_longitude: event.target.value })} /></label>
                <label><span>Destination latitude</span><input type="number" step="any" min="-90" max="90" required value={tripDraft.destination_latitude} onChange={(event) => setTripDraft({ ...tripDraft, destination_latitude: event.target.value })} /></label>
                <label><span>Destination longitude</span><input type="number" step="any" min="-180" max="180" required value={tripDraft.destination_longitude} onChange={(event) => setTripDraft({ ...tripDraft, destination_longitude: event.target.value })} /></label>
                <label><span>Route preference</span><select value={tripDraft.route_preference} onChange={(event) => setTripDraft({ ...tripDraft, route_preference: event.target.value })}><option value="fastest">Fastest (provider duration)</option><option value="shortest">Shortest (requires route alternatives)</option></select></label>
              </div>
              <p className="form-hint">Enter coordinates directly. The default OSRM public demo may not return alternatives for shortest-route selection; no route is fabricated when it cannot confirm one.</p>
              <div className="form-actions"><button className="primary-button" disabled={saving}>{saving ? "Calculating…" : "Calculate route & schedule"}</button></div>
            </form>
          )}

          <div className="operations-list">
            {loading ? <p role="status">Loading trips…</p> : visibleTrips.length === 0 ? <p className="empty-state">No trips scheduled.</p> : visibleTrips.map((trip) => {
              const latestLocation = locations.find(
                (item) => item.vehicle_id === trip.vehicle_id && item.trip_id === trip.id
              );
              const stale = latestLocation && now > 0 && now - new Date(latestLocation.recorded_at).getTime() > 15 * 60 * 1000;
              return (
                <article className="operation-card" key={trip.id}>
                  <div className="operation-card-heading">
                    <span className="operation-icon"><Route size={20} /></span>
                    <div><h3>Trip #{trip.id}{trip.shipment_id ? ` · shipment #${trip.shipment_id}` : ""}</h3><p>{trip.status.replaceAll("_", " ")}</p></div>
                    <span className="operation-spacer" />
                    <span className="operation-status-badge">{trip.route_preference}</span>
                  </div>
                  <p><Truck size={15} /> Vehicle #{trip.vehicle_id} · Driver #{trip.driver_id} · Scheduled {formatDate(trip.scheduled_at)}</p>
                  <p><strong>Route estimate:</strong> {trip.distance_meters == null ? "Unavailable" : `${(trip.distance_meters / 1000).toFixed(1)} km`} · {trip.duration_seconds == null ? "ETA unavailable" : `${Math.round(trip.duration_seconds / 60)} min`} (no live traffic data)</p>
                  <p><strong>Estimated arrival:</strong> {formatDate(trip.estimated_arrival)}</p>
                  <a href={routeLink(trip)} target="_blank" rel="noreferrer"><MapPin size={15} /> View route on OpenStreetMap/OSRM</a>
                  <iframe
                    className="operation-map"
                    title={`OpenStreetMap trip map for trip ${trip.id}`}
                    src={mapEmbedLink([
                      { latitude: trip.origin_latitude, longitude: trip.origin_longitude },
                      { latitude: trip.destination_latitude, longitude: trip.destination_longitude },
                    ])}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  <RoutePreview trip={trip} />
                  <div className="operation-actions">
                    <button className="table-button" onClick={() => loadLocationHistory(trip.id)}>Location history</button>
                    {trip.status === "SCHEDULED" && <button className="secondary-button" onClick={() => updateTripStatus(trip, "IN_PROGRESS")}>Start trip</button>}
                    {trip.status === "IN_PROGRESS" && <button className="primary-button" onClick={() => updateTripStatus(trip, "COMPLETED")}>Complete trip</button>}
                    {!isDriver && trip.status === "SCHEDULED" && <button className="secondary-button" onClick={() => updateTripStatus(trip, "CANCELLED")}>Cancel</button>}
                    {!isDriver && ["SCHEDULED", "IN_PROGRESS"].includes(trip.status) && <button className="secondary-button" onClick={() => recalculateRoute(trip, trip.route_preference)}>Recalculate route</button>}
                    {trip.status === "IN_PROGRESS" && (
                      <>
                        <button className="secondary-button" onClick={() => sendBrowserLocation(trip)}>Share device GPS</button>
                        {!isDriver && (
                          <label className="simulated-location-control">
                            <span>Simulated location (not real GPS)</span>
                            <input type="number" step="any" min="-90" max="90" placeholder="Latitude" value={locationDrafts[trip.id]?.latitude ?? ""} onChange={(event) => setLocationDrafts((current) => ({ ...current, [trip.id]: { ...current[trip.id], latitude: event.target.value } }))} />
                            <input type="number" step="any" min="-180" max="180" placeholder="Longitude" value={locationDrafts[trip.id]?.longitude ?? ""} onChange={(event) => setLocationDrafts((current) => ({ ...current, [trip.id]: { ...current[trip.id], longitude: event.target.value } }))} />
                            <button className="secondary-button" onClick={() => sendSimulatedLocation(trip)}>Save simulated point</button>
                          </label>
                        )}
                      </>
                    )}
                  </div>
                  {latestLocation && (
                    <>
                      <p className={stale ? "location-stale" : ""}>
                        Latest {latestLocation.source === "SIMULATED" ? "SIMULATED" : "DEVICE GPS (client-reported)"} point: {latestLocation.latitude.toFixed(5)}, {latestLocation.longitude.toFixed(5)} · {formatDate(latestLocation.recorded_at)}{stale ? " · stale (>15 min)" : ""}
                        {" · "}<a href={mapLink(latestLocation.latitude, latestLocation.longitude)} target="_blank" rel="noreferrer">Map</a>
                      </p>
                      <iframe
                        className="operation-map"
                        title={`OpenStreetMap latest location for trip ${trip.id}`}
                        src={mapEmbedLink([{ latitude: latestLocation.latitude, longitude: latestLocation.longitude }])}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    </>
                  )}
                  {locationHistory[trip.id] && (
                    <ol className="shipment-history">
                      {locationHistory[trip.id].map((location) => (
                        <li key={location.id}>
                          {location.source === "SIMULATED" ? "SIMULATED" : "DEVICE GPS (client-reported)"} · {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} · {formatDate(location.recorded_at)}
                        </li>
                      ))}
                      {locationHistory[trip.id].length === 0 && <li>No location updates recorded for this trip.</li>}
                    </ol>
                  )}
                  {trip.route_geometry && <p className="form-hint">Route line is saved from the routing provider; map links open the provider's route view.</p>}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

export default OperationsSection;
