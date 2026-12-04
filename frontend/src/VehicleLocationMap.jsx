import { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  GeoJSON,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./VehicleLocationMap.css";

const simulatedIcon = L.divIcon({
  className: "fleet-location-marker fleet-location-marker-simulated",
  html: "<span></span>",
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

const deviceIcon = L.divIcon({
  className: "fleet-location-marker fleet-location-marker-device",
  html: "<span></span>",
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function formatTimestamp(value) {
  if (!value) return "Timestamp unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Timestamp unavailable"
    : date.toLocaleString();
}

function parseRouteGeometry(trip) {
  if (!trip?.route_geometry) return null;

  try {
    const geometry = JSON.parse(trip.route_geometry);
    if (
      geometry?.type !== "LineString"
      || !Array.isArray(geometry.coordinates)
      || geometry.coordinates.length < 2
    ) {
      return null;
    }

    const hasValidCoordinates = geometry.coordinates.every((coordinate) =>
      Array.isArray(coordinate)
      && coordinate.length >= 2
      && Number.isFinite(coordinate[0])
      && Number.isFinite(coordinate[1])
      && coordinate[0] >= -180
      && coordinate[0] <= 180
      && coordinate[1] >= -90
      && coordinate[1] <= 90
    );
    return hasValidCoordinates
      ? { type: "Feature", properties: { tripId: trip.id }, geometry }
      : null;
  } catch {
    return null;
  }
}

function MapViewport({ points }) {
  const map = useMap();

  useEffect(() => {
    if (points.length === 1) {
      map.setView(points[0], 12);
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 13 });
    }
  }, [map, points]);

  return null;
}

function VehicleLocationMap({ locations, trips, vehicles, drivers = [], loading, error }) {
  const validLocations = useMemo(
    () => locations.filter((location) =>
      Number.isFinite(location.latitude)
      && location.latitude >= -90
      && location.latitude <= 90
      && Number.isFinite(location.longitude)
      && location.longitude >= -180
      && location.longitude <= 180
    ),
    [locations]
  );
  const tripById = useMemo(
    () => new Map(trips.map((trip) => [trip.id, trip])),
    [trips]
  );
  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles]
  );
  const driverById = useMemo(
    () => new Map(drivers.map((driver) => [driver.id, driver])),
    [drivers]
  );
  const unavailableVehicles = vehicles.filter(
    (vehicle) => !validLocations.some((location) => location.vehicle_id === vehicle.id)
  );
  const routeFeatures = useMemo(() => {
    const locationTripIds = new Set(
      validLocations.map((location) => location.trip_id).filter(Number.isInteger)
    );
    return trips
      .filter((trip) => locationTripIds.has(trip.id))
      .map((trip) => parseRouteGeometry(trip))
      .filter(Boolean);
  }, [trips, validLocations]);
  const mapPoints = useMemo(() => {
    const locationPoints = validLocations.map((location) => [
      location.latitude,
      location.longitude,
    ]);
    const routePoints = routeFeatures.flatMap((feature) =>
      feature.geometry.coordinates.map(([longitude, latitude]) => [latitude, longitude])
    );
    return [...locationPoints, ...routePoints];
  }, [routeFeatures, validLocations]);

  return (
    <section className="fleet-location-panel panel" aria-labelledby="fleet-location-title">
      <div className="panel-heading fleet-location-heading">
        <div>
          <h2 id="fleet-location-title">Vehicle location map</h2>
          <p>Saved vehicle locations from FleetFlow. Map tiles provided by OpenStreetMap.</p>
        </div>
        {!loading && !error && (
          <span className="fleet-location-count">
            {validLocations.length} located · {unavailableVehicles.length} unavailable
          </span>
        )}
      </div>

      {loading ? (
        <p className="fleet-location-state" role="status">Loading saved vehicle locations…</p>
      ) : error ? (
        <p className="fleet-location-state fleet-location-error" role="alert">
          {error}
        </p>
      ) : validLocations.length === 0 ? (
        <p className="fleet-location-state" role="status">
          LOCATION UNAVAILABLE — no saved coordinates are available for these vehicles. No marker is shown without a recorded location.
        </p>
      ) : (
        <>
          <div className="fleet-location-legend" aria-label="Location source legend">
            <span><i className="fleet-location-legend-dot simulated" /> SIMULATED — not live GPS</span>
            <span><i className="fleet-location-legend-dot device" /> Device GPS — client-reported</span>
          </div>
          <MapContainer
            className="fleet-location-map"
            center={[0, 0]}
            zoom={2}
            scrollWheelZoom
            aria-label="Interactive map of saved vehicle locations"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapViewport points={mapPoints} />
            {routeFeatures.map((feature) => (
              <GeoJSON
                key={`trip-route-${feature.properties.tripId}`}
                data={feature}
                style={{ color: "#2563eb", weight: 4, opacity: 0.75 }}
              />
            ))}
            {validLocations.map((location) => {
              const vehicle = vehicleById.get(location.vehicle_id);
              const trip = tripById.get(location.trip_id);
              const simulated = location.source === "SIMULATED";
              return (
                <Marker
                  key={location.vehicle_id}
                  position={[location.latitude, location.longitude]}
                  icon={simulated ? simulatedIcon : deviceIcon}
                >
                  <Popup>
                    <div className="fleet-location-popup">
                      <strong>
                        {vehicle?.registration_number
                          ? `${vehicle.registration_number} · Vehicle #${location.vehicle_id}`
                          : `Vehicle #${location.vehicle_id}`}
                      </strong>
                      <span>
                        Driver: {driverById.get(vehicle?.assigned_driver_id)?.full_name || "Not assigned"}
                      </span>
                      <span>Vehicle status: {vehicle?.status || "Unavailable"}</span>
                      <span>
                        Trip: {location.trip_id == null ? "Not linked" : `#${location.trip_id}`}
                        {trip?.status ? ` · ${trip.status.replaceAll("_", " ")}` : ""}
                      </span>
                      <span>
                        {location.source === "SIMULATED"
                          ? "SIMULATED — not live GPS"
                          : `${location.source || "UNKNOWN"} — client-reported`}
                      </span>
                      <span>
                        {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
                      </span>
                      <span>Recorded: {formatTimestamp(location.recorded_at)}</span>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>
          <p className="fleet-location-map-note">
            Select a marker for vehicle, trip, source, coordinates, and timestamp. Route lines
            appear when saved route geometry is available for a located trip.
          </p>
        </>
      )}
    </section>
  );
}

export default VehicleLocationMap;
