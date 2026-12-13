# FleetFlow Architecture & Technical Specification

## 1. Executive Architecture Overview

FleetFlow is engineered around a modular, event-driven, decoupled client-server architecture designed for high-concurrency telematics, sub-second route calculation, and real-time operational visibility across supply chain networks.

### Architecture Topology Diagram

```
+--------------------------------------------------------------------------------------------------------+
|                                  PRESENTATION LAYER (React 18 + Vite)                                  |
|                                                                                                        |
|  +-------------------+  +-------------------+  +-------------------+  +-----------------------------+  |
|  | Operations Center |  | Live GPS Tracking |  | Vehicle & Drivers |  | Shipment & Route Planner   |  |
|  | (KPIs & Trends)   |  | (Vector / Leaflet)|  | Management        |  | (AI Multi-Strategy Engine)  |  |
|  +-------------------+  +-------------------+  +-------------------+  +-----------------------------+  |
|  +-------------------+  +-------------------+  +-------------------+  +-----------------------------+  |
|  | Maintenance Hub   |  | Analytics Engine  |  | Reports & Export  |  | Role-Based Access (RBAC)    |  |
|  | (5 Categories)    |  | (Fuel & Fleet)    |  | (PDF/Excel/CSV)   |  | (Admin/Manager/Driver/Disp) |  |
|  +-------------------+  +-------------------+  +-------------------+  +-----------------------------+  |
+--------------------------------------------------------------------------------------------------------+
                                                    │
                                     HTTPS REST / WSS WebSocket
                                                    │
+--------------------------------------------------------------------------------------------------------+
|                                  API GATEWAY & PROTOCOL LAYER (FastAPI)                                |
|                                                                                                        |
|  +--------------------------------+ +--------------------------------+ +-----------------------------+ |
|  | JWT Bearer Token Authenticator | | CORS & Origin Filter           | | Connection Manager          | |
|  | & RBAC Permission Enforcer     | | Allow Origin: localhost:5173   | | WebSocket Broadcaster       | |
|  +--------------------------------+ +--------------------------------+ +-----------------------------+ |
+--------------------------------------------------------------------------------------------------------+
                                                    │
+--------------------------------------------------------------------------------------------------------+
|                                      APPLICATION SERVICES & DOMAIN LOGIC                               |
|                                                                                                        |
|  +---------------------+ +---------------------+ +---------------------+ +--------------------------+ |
|  | Fleet Service       | | Driver Service      | | Shipment Tracker    | | Route Optimizer          | |
|  | - Reg No, Specs     | | - HTV Licensing     | | - Status Progression| | - Shortest (Dijkstra)    | |
|  | - Telematics Fuel   | | - Safety Scores     | | - Milestone History | | - Fastest (Expressway)   | |
|  | - Status Lifecycle  | | - Attendance Rate   | | - Dynamic ETA       | | - Fuel Efficient         | |
|  +---------------------+ +---------------------+ +---------------------+ | - Traffic Avoidance      | |
|  +---------------------+ +---------------------+ +---------------------+ +--------------------------+ |
|  | Maintenance Engine  | | Telematics Engine   | | Notification Hub    | | Reporting Service        | |
|  | - 5 Core Categories | | - Background Loop   | | - In-App, Email, SMS| | - Formatted HTML/PDF     | |
|  | - Cost & Sign-off   | | - Geofence Polygons | | - IoT Push Trigger  | | - Microsoft Excel / CSV  | |
|  +---------------------+ +---------------------+ +---------------------+ +--------------------------+ |
+--------------------------------------------------------------------------------------------------------+
                                                    │
+--------------------------------------------------------------------------------------------------------+
|                                    PERSISTENCE & DATA STORAGE LAYER                                    |
|                                                                                                        |
|  +--------------------------------------------+  +---------------------------------------------------+ |
|  | PostgreSQL 16 (Relational Database)        |  | Redis 7 (In-Memory Telemetry Cache & Queues)       | |
|  | - Users, Vehicles, Drivers, Shipments,     |  | - Ephemeral GPS coordinate buffer                 | |
|  |   Milestones, Maintenance, Routes, Logs    |  | - Fast vehicle state lookup                       | |
|  | - Zero-config SQLite fallback for local dev|  |                                                   | |
|  +--------------------------------------------+  +---------------------------------------------------+ |
+--------------------------------------------------------------------------------------------------------+
```

---

## 2. Database Entity Relationship (ER) Schema

### 1. `users`
- `id` (PK, Integer)
- `name` (String, 120)
- `email` (String, 180, Unique)
- `password_hash` (String, 255)
- `role` (String, 50) — *Administrator*, *Fleet Manager*, *Dispatcher*, *Driver*
- `phone` (String, 30)
- `department` (String, 100)
- `is_active` (Boolean)
- `created_at` (DateTime)

### 2. `vehicles`
- `id` (PK, Integer)
- `registration_number` (String, 50, Unique)
- `vehicle_type` (String, 50) — *Heavy Cargo Truck*, *Medium Express Van*, *Refrigerated Carrier*, *Mini Cargo Truck*
- `capacity` (Float) — *Metric tons*
- `fuel_type` (String, 30) — *Diesel*, *Electric*, *CNG*, *Hybrid*
- `driver_name` (String, 120)
- `driver_id` (FK &rarr; `drivers.id`)
- `status` (String, 40) — *Available*, *On Trip*, *Maintenance*, *Inactive*
- `fuel_level` (Float) — *0 to 100%*
- `odometer_km` (Float)
- `current_lat` (Float)
- `current_lng` (Float)
- `speed_kmh` (Float)
- `heading_deg` (Float)
- `last_service_date` (String)

### 3. `drivers`
- `id` (PK, Integer)
- `name` (String, 120)
- `email` (String, 180, Unique)
- `phone` (String, 30)
- `license_number` (String, 80, Unique)
- `license_type` (String, 50)
- `experience_years` (Integer)
- `assigned_vehicle` (String, 50)
- `status` (String, 40) — *Active*, *On Trip*, *Off Duty*
- `attendance_rate` (Float)
- `performance_score` (Float)
- `safety_rating` (Float) — *1.0 to 5.0*
- `total_trips` (Integer)
- `total_distance_km` (Float)
- `joining_date` (String)

### 4. `shipments`
- `id` (PK, Integer)
- `tracking_code` (String, 60, Unique)
- `customer_name` (String, 120)
- `cargo_type` (String, 80)
- `cargo_weight` (Float)
- `priority` (String, 30) — *Low*, *Standard*, *Urgent*, *Express*
- `origin` (String, 120)
- `destination` (String, 120)
- `driver_name` (String, 120)
- `vehicle_reg` (String, 50)
- `status` (String, 40) — *Created*, *Assigned*, *In Transit*, *Delayed*, *Delivered*, *Cancelled*
- `progress` (Integer) — *0 to 100%*
- `eta` (String, 80)
- `distance_km` (Float)
- `estimated_time_hours` (Float)

### 5. `shipment_milestones`
- `id` (PK, Integer)
- `shipment_id` (FK &rarr; `shipments.id`)
- `status` (String, 50)
- `location` (String, 120)
- `notes` (Text)
- `timestamp` (DateTime)

### 6. `route_plans`
- `id` (PK, Integer)
- `route_code` (String, 50, Unique)
- `name` (String, 150)
- `origin` (String, 120)
- `destination` (String, 120)
- `optimization_type` (String, 50) — *Shortest*, *Fastest*, *Traffic Avoidance*, *Fuel Efficient*
- `distance_km` (Float)
- `eta` (String, 50)
- `traffic_level` (String, 30) — *Low*, *Moderate*, *Heavy*
- `fuel_estimate_liters` (Float)
- `cost_estimate` (Float)
- `status` (String, 40) — *Optimized*, *Recalculated*, *In Use*

### 7. `maintenance_records`
- `id` (PK, Integer)
- `vehicle_reg` (String, 50)
- `vehicle_id` (FK &rarr; `vehicles.id`)
- `category` (String, 60) — *Oil Change*, *Tire Replacement*, *Engine Service*, *Brake Service*, *General Inspection*
- `description` (Text)
- `scheduled_date` (String, 40)
- `completed_date` (String, 40)
- `cost` (Float)
- `status` (String, 40) — *Scheduled*, *Due Soon*, *Overdue*, *Completed*
- `technician` (String, 100)

### 8. `notifications`
- `id` (PK, Integer)
- `title` (String, 150)
- `message` (Text)
- `category` (String, 50) — *maintenance*, *shipment*, *driver*, *route*, *system*
- `channel` (String, 30) — *in_app*, *email*, *sms*, *push*
- `severity` (String, 30) — *info*, *warning*, *danger*, *success*
- `is_read` (Boolean)
- `created_at` (DateTime)

---

## 3. Real-Time Telematics & Geospatial Processing

1. **Background Broadcaster**:
   - An asynchronous asyncio coroutine (`telemetry_broadcaster`) runs in the FastAPI process lifecycle.
   - Every 2.5–3 seconds, it generates waypoint-interpolated geospatial GPS coordinates `(lat, lng)`, vehicle velocity, fuel burn delta, and heading azimuth.
   - Data is dispatched via WebSocket (`/ws/telematics`) using non-blocking connection broadcast loops.

2. **Route Optimization Formula**:
   - Uses the **Haversine Great-Circle Distance** formula:
     $$\Delta\sigma = 2 \arcsin \left( \sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos\phi_1 \cos\phi_2 \sin^2\left(\frac{\Delta\lambda}{2}\right)} \right)$$
     $$d = R \cdot \Delta\sigma$$
   - Factors in road curvature indices, expressway speed limits ($78 \text{ km/h}$ for Fastest vs $52 \text{ km/h}$ for Shortest), and congestion delays for dynamic ETA estimation.
