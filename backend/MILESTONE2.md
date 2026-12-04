# FleetFlow Milestone 2: shipments, trips, and tracking

## Scope and migration state

Milestone 2 adds shipment status/history, trip scheduling, route estimates,
location history, and authenticated live updates while retaining the existing
authentication, fleet, driver, and dashboard APIs.

The additive Milestone 2 Alembic revision is
`58e4a1c73b90_add_shipment_trip_tracking.py`, based on revision
`c91f4b2e7a60`. It creates `shipments`, `shipment_status_history`, `trips`, and
`vehicle_locations`; it does not alter existing tables or records. Its
downgrade drops those tables and therefore destroys Milestone 2 records.

The later additive revision
`a6b9c43fd821_add_maintenance_and_fuel_logs.py` is based on `58e4a1c73b90`.
It creates `maintenance_records` and `fuel_logs`, with validation constraints
and indexes. It does not alter or remove existing tables or records; its
downgrade removes both new tables and any records in them. The development
database was verified at revision `a6b9c43fd821` after a validated backup.
Always inspect the current revision of the target database rather than
assuming it matches this development database.

Before migrating any database with data, take and validate a backup. From
`backend`, use:

```powershell
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Do not run `downgrade` against a database containing records in the affected
tables unless intentionally discarding them.

## API overview

All endpoints except the live WebSocket require an approved, active user
session. API paths are relative to the FastAPI host.

| Method | Path | Access |
| --- | --- | --- |
| `POST`, `GET` | `/shipments` | Create: ADMIN, FLEET_MANAGER, DISPATCHER; list: all roles, drivers see assigned shipments only |
| `GET`, `PATCH` | `/shipments/{id}` | Read: role-scoped; update: operations roles, drivers may update only their assigned shipment status |
| `GET` | `/shipments/{id}/history` | Same visibility as the shipment |
| `POST`, `GET` | `/trips` | Create: ADMIN, FLEET_MANAGER, DISPATCHER; list: drivers see their own trips |
| `PATCH` | `/trips/{id}/assignment` | ADMIN, FLEET_MANAGER, DISPATCHER; scheduled trip assignments only |
| `PATCH` | `/trips/{id}/status` | Operations roles and the assigned driver |
| `POST` | `/trips/{id}/route` | ADMIN, FLEET_MANAGER, DISPATCHER |
| `POST`, `GET` | `/trips/{id}/locations` | Assigned driver and operations roles; location writes require an in-progress trip |
| `GET` | `/locations/latest` | Operations roles see fleet locations; drivers see vehicles assigned to their profile |
| `GET`, `POST` | `/drivers/me/attendance` | Drivers can view their own recent attendance events and record check-in/check-out |
| `GET` | `/drivers/{id}/performance` | ADMIN, FLEET_MANAGER, DISPATCHER; Drivers can read their own aggregate metrics only |
| `GET` | `/maintenance` | ADMIN, FLEET_MANAGER, DISPATCHER; Drivers are restricted to assigned vehicles |
| `POST` | `/maintenance` | ADMIN, FLEET_MANAGER |
| `GET` | `/maintenance/alerts` | Operations roles; Drivers receive alerts for assigned vehicles only |
| `GET` | `/maintenance/my-vehicle` | Drivers see maintenance records for vehicles assigned to their own driver profile |
| `GET` | `/maintenance/{id}` | ADMIN, FLEET_MANAGER, DISPATCHER; Drivers are restricted to assigned vehicles |
| `PATCH` | `/maintenance/{id}` | ADMIN, FLEET_MANAGER; status transitions enforced |
| `GET`, `POST` | `/fuel` | ADMIN, FLEET_MANAGER |
| `GET` | `/fuel/summary` | ADMIN, FLEET_MANAGER; recorded quantity and cost only |
| `POST` | `/auth/ws-ticket` | Approved authenticated user; issues a 60-second WebSocket ticket |
| WebSocket | `/ws/updates?ticket=...` | Authenticated; drivers receive events only for their assigned driver profile |

Shipment status transitions are enforced server-side. Assigning a vehicle and
driver is an atomic pair; the driver and vehicle must exist, the driver must be
available, and the vehicle must not be in maintenance. Trip assignments are
checked for schedule overlap. Assignment updates lock the trip, driver, and
vehicle rows; a trip's driver and vehicle can be changed only while it is
scheduled. A selected shipment must be unassigned or already linked to that
trip and match the selected driver/vehicle. Shipment assignment can be cleared
from a scheduled trip; vehicle-driver links can be cleared only when no
scheduled or active trip prevents it. Lists are limited to the most recent 200
shipments/trips; location history is limited to 500 updates per request.

Driver attendance is recorded as timestamped `CHECKED_IN` and `CHECKED_OUT`
events in the existing `attendance_logs` table. A driver can check out only
after checking in that UTC day; repeating the same transition is rejected.
This workflow does not add a checkout column or require a migration. The
driver attendance and maintenance endpoints scope results to the authenticated
driver's linked profile and assigned vehicle.

The reusable Driver Profile reads existing driver, vehicle, trip, shipment,
and location endpoints. Its performance endpoint aggregates all trips and
shipments for the selected driver rather than relying on the 200-row display
lists. The on-time delivery percentage compares completed linked-trip times
with their recorded ETA and includes only records with both timestamps. It is
an ETA comparison, not a live-traffic or independently audited delivery metric.
Actual distance travelled, At Stop state, GPS speed, driver address/emergency
contact, profile photo, and license document/verification data are not stored;
the profile shows them as unavailable. GPS source labels remain
client-reported, not hardware-attested.

`/dashboard/stats` includes vehicle, trip, and shipment status counts. Its
seven-day scheduled-trip activity is system-wide for non-Driver operations
roles and is restricted to the signed-in driver's trips for Drivers.
Maintenance reads are available to Dispatchers and are scoped to assigned
vehicles for Drivers; maintenance creation and updates remain restricted to
ADMIN and FLEET_MANAGER. Fuel APIs remain restricted to those management roles.
Fuel-consumption efficiency is not inferred from isolated odometer readings;
the system requires complete full-tank refill baselines before reporting
consumption.

The WebSocket emits JSON events such as `shipment.updated`, `trip.updated`,
`trip.route_recalculated`, and `location.updated`. Clients obtain a short-lived
ticket over authenticated HTTPS/HTTP before connecting. Tickets in a WebSocket
URL are brief-lived but may still be visible to infrastructure URL logs;
configure reverse-proxy logging to avoid retaining query strings.

## Maps, routing, ETA, and location

- The frontend displays OpenStreetMap-compatible map embeds and links. Set
  `VITE_OSM_EMBED_URL` in `frontend/.env` to change the embed endpoint. Follow
  the selected map provider's tile policy and attribution requirements.
- Trip creation requires explicit origin and destination coordinates; there
  is no address geocoder in this milestone. This avoids silently inventing
  coordinates from text addresses.
- Routing calls the configurable `OSRM_ROUTING_URL` environment variable. If
  absent, the backend uses the public OSRM demo endpoint. Coordinates are sent
  to that provider. Its public service has usage policies, is not an unlimited
  or guaranteed production service, and may be unavailable.
- Fastest route chooses the returned alternative with the smallest provider
  duration. Shortest route chooses the minimum distance only if the provider
  returns multiple alternatives; otherwise the API returns an explicit error.
  OSRM/public-demo output is a route estimate, not live traffic. Traffic-aware
  ETA is not implemented.
- ETA uses the provider duration and trip schedule (or the current time after
  route recalculation). It is not a live traffic prediction.
- **Share device GPS** uses the browser Geolocation API only after the user
  grants permission. Production browser geolocation requires HTTPS; localhost
  is generally treated as a secure context. Device source labels are
  client-reported and are not hardware-attested.
- **Simulated location** is separately labelled and requires manually entered
  coordinates. It is stored as `SIMULATED`; the application does not generate
  fake movement or describe this as real GPS.
- Location updates are accepted only for in-progress trips. Last-update time
  is shown; entries older than 15 minutes are marked stale. No email/SMS alerts
  are configured; status changes are persisted and broadcast live while
  connected.

To test actual browser GPS locally, use an approved driver's account linked to
a driver profile, schedule and start that driver's trip, open the frontend on
localhost, choose **Share device GPS**, and allow location access in the
browser. To test demonstration mode, enter coordinates under **Simulated
location (not real GPS)** and save the point.

## Local checks

Run the frontend from `frontend`:

```powershell
npm run dev
npm run lint
npm run build
```

Run the backend routing and request-validation tests from `backend`:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Start PostgreSQL and Redis only when ready to test persistence:

```powershell
docker compose up -d postgres redis
```

Before using real local data, check the current migration state and take a
backup. Do not use production user or location data for demonstrations.

## Current limitations

- No frontend address geocoding, email/SMS notification, real-time traffic,
  automatic GPS polling, GPS hardware integration, or long-term background
  worker is included.
- WebSocket delivery is process-local; multiple API worker processes need a
  shared pub/sub broker before they can broadcast to clients connected to
  different workers. Redis is present in the stack but is not yet wired into
  this event manager.
- Public OSM/OSRM service availability and usage limits are outside FleetFlow's
  control. A production deployment should configure a compliant provider or
  self-host routing and map services.
- The existing Docker Compose file provides PostgreSQL and Redis only. API
  and frontend production containers/deployment remain for Milestone 4.
