# FleetFlow REST API Reference

The FleetFlow API conforms to REST principles and uses JSON for payloads and responses. All protected endpoints require a JWT Bearer Token passed via the `Authorization: Bearer <TOKEN>` header.

Interactive documentation:
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`

---

## 1. Authentication Endpoints

### `POST /api/auth/login`
Authenticates a user and returns a signed JWT access token.
- **Request Body**:
```json
{
  "email": "admin@fleetflow.com",
  "password": "admin123"
}
```
- **Response** (`200 OK`):
```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "bearer",
  "user_id": 1,
  "name": "Alexander Vance (Admin)",
  "email": "admin@fleetflow.com",
  "role": "Administrator"
}
```

### `GET /api/auth/me`
Retrieves the authenticated user's profile and active permissions.

---

## 2. Fleet Vehicle Endpoints

### `GET /api/vehicles`
Query Parameters:
- `status`: Filter by *Available*, *On Trip*, *Maintenance*, *Inactive*
- `type`: Filter by *Heavy Cargo Truck*, *Medium Express Van*, etc.
- `search`: Search by registration plate number or assigned driver

### `POST /api/vehicles`
Registers a new vehicle in the fleet registry.

### `POST /api/vehicles/{id}/assign-driver`
Query Parameters:
- `driver_id`: Driver ID to allocate to the vehicle.

---

## 3. Driver Management Endpoints

### `GET /api/drivers`
Returns registered commercial drivers with safety scores and attendance records.

### `POST /api/drivers`
Registers a new transport driver with commercial HTV license credentials.

### `GET /api/drivers/{id}/activity-logs`
Returns the driver's full history: completed trips, total distance driven, and assigned consignments.

---

## 4. Shipment Tracking Endpoints

### `GET /api/shipments`
Query Parameters:
- `status`: *Created*, *Assigned*, *In Transit*, *Delayed*, *Delivered*, *Cancelled*
- `priority`: *Low*, *Standard*, *Urgent*, *Express*

### `POST /api/shipments`
Books a new consignment and logs the initial origin depot milestone.

### `PUT /api/shipments/{id}/status`
Updates status, progress (0–100%), current location checkpoint, and audit remarks.

---

## 5. Route Optimization Endpoints

### `POST /api/routes/optimize`
Query Parameters:
- `origin`: Origin city (e.g. *Vijayawada*)
- `destination`: Destination city (e.g. *Hyderabad*)
- `strategy`: *Shortest*, *Fastest*, *Traffic Avoidance*, *Fuel Efficient*
- `save`: Boolean (true to store in route plan registry)

### `POST /api/routes/{id}/recalculate`
Dynamically recalculates an existing corridor around traffic bottlenecks and broadcasts an alert.

---

## 6. Vehicle Maintenance Endpoints

### `GET /api/maintenance`
Query Parameters:
- `category`: *Oil Change*, *Tire Replacement*, *Engine Service*, *Brake Service*, *General Inspection*
- `status`: *Scheduled*, *Due Soon*, *Overdue*, *Completed*

### `POST /api/maintenance`
Schedules a maintenance ticket. If marked *Overdue*, vehicle status is automatically set to *Maintenance*.

### `PUT /api/maintenance/{id}/complete`
Signs off maintenance ticket, logs final certified repair cost, and returns vehicle to *Available* pool.

---

## 7. Reports & Export Endpoints

### `GET /api/reports/export`
Query Parameters:
- `report_type`: *fleet*, *fuel*, *drivers*, *deliveries*, *maintenance*
- `export_format`: *csv*, *excel*, *pdf*, *json*

---

## 8. WebSocket Live Telematics

### `WS /ws/telematics`
Bidirectional WebSocket streaming real-time vehicle GPS coordinates, speeds, fuel burn, and geofence updates.
