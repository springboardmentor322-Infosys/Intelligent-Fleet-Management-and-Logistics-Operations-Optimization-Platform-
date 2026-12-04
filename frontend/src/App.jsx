import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  LayoutDashboard,
  Truck,
  Users,
  Search,
  Menu,
  LogOut,
  RefreshCcw,
  Wrench,
  Fuel,
  CircleUser,
  ArrowUpRight,
  ShieldAlert,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  CheckCircle2,
  MapPinned,
  Gauge,
  ArrowRight,
  PackageCheck,
  Route,
  ClipboardCheck,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import "./App.css";
import api from "./api";
import OperationsSection from "./OperationsSection";
import MaintenanceSection from "./MaintenanceSection";
import FuelSection from "./FuelSection";
import DriverAssignment from "./DriverAssignment";
import DriverMonitoring from "./DriverMonitoring";
import DriverProfile from "./DriverProfile";
import fleetHero from "./assets/fleet-hero.svg";

const AdminDashboard = lazy(() => import("./AdminDashboard"));
const FleetManagerDashboard = lazy(() => import("./FleetManagerDashboard"));
const DispatcherDashboard = lazy(() => import("./DispatcherDashboard"));
const DriverDashboard = lazy(() => import("./DriverDashboard"));

const landingFeatures = [
  {
    icon: Truck,
    title: "Fleet and Vehicle Management",
    description: "Keep vehicle details, status, capacity, and assignments organized in one live fleet view.",
  },
  {
    icon: Users,
    title: "Driver Management",
    description: "Connect driver profiles to your operations and make availability easier to coordinate.",
  },
  {
    icon: PackageCheck,
    title: "Shipment and Trip Tracking",
    description: "Follow shipments and trips from dispatch through delivery with clearer operational context.",
  },
  {
    icon: Route,
    title: "Route Planning and Dispatch",
    description: "Coordinate routes and dispatch decisions with a shared view of vehicles and drivers.",
  },
  {
    icon: Wrench,
    title: "Vehicle Maintenance",
    description: "See maintenance status at a glance and keep service needs from getting lost in the daily rush.",
  },
  {
    icon: Gauge,
    title: "Fuel and Performance Analytics",
    description: "Understand fleet utilization and operating performance through useful, centralized insights.",
  },
];

function LandingPage({ authenticated }) {
  const benefits = [
    "Centralize fleet operations in a single workspace.",
    "Monitor vehicles, drivers, and shipments with less guesswork.",
    "Improve driver and vehicle allocation across daily operations.",
    "Keep maintenance requirements visible to the whole team.",
    "Understand operational performance with a clearer view of the fleet.",
  ];

  return (
    <main className="landing-page">
      <header className="landing-header">
        <nav className="landing-nav" aria-label="Main navigation">
          <Link className="landing-brand" to="/" aria-label="FleetFlow home">
            <span className="landing-brand-icon"><Truck size={22} strokeWidth={2.2} /></span>
            <span>Fleet<span>Flow</span></span>
          </Link>
          <div className="landing-nav-links">
            <Link className="landing-nav-link active" to="/">Home</Link>
            <a className="landing-nav-link" href="#features">Features</a>
            <a className="landing-nav-link" href="#about">About</a>
          </div>
          <div className="landing-nav-actions">
            <Link className="landing-login-link" to={authenticated ? "/dashboard" : "/login"}>
              {authenticated ? "Dashboard" : "Login"}
            </Link>
            <Link className="landing-button landing-button-small" to={authenticated ? "/dashboard" : "/register"}>
              Get Started <ArrowRight size={16} />
            </Link>
          </div>
        </nav>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-inner">
          <div className="landing-hero-copy">
            <span className="landing-kicker"><span /> FLEET OPERATIONS, IN SYNC</span>
            <h1>Your Fleet. Your Operations. <span>One Platform.</span></h1>
            <p>
              FleetFlow helps you manage vehicles, drivers, shipments, routes, and fleet
              performance from one centralized logistics management platform.
            </p>
            <div className="landing-hero-actions">
              <Link className="landing-button" to={authenticated ? "/dashboard" : "/register"}>
                Get Started <ArrowRight size={17} />
              </Link>
              <a className="landing-button landing-button-secondary" href="#features">
                Explore Features <ArrowUpRight size={17} />
              </a>
              <Link className="landing-hero-login" to="/login">
                Login <ArrowRight size={16} />
              </Link>
            </div>
            <div className="landing-proof">
              <span className="landing-proof-icon"><ClipboardCheck size={17} /></span>
              <span><strong>Built for clearer operations</strong><small>Vehicles, people, and performance in one place</small></span>
            </div>
          </div>
          <div className="landing-hero-art">
            <div className="landing-art-glow" aria-hidden="true" />
            <img
              src={fleetHero}
              alt="Fleet management illustration with delivery trucks, route tracking, a dashboard, and a logistics operator"
              fetchPriority="high"
            />
            <div className="landing-art-caption">
              <span className="landing-live-dot" />
              Fleet visibility, at a glance
            </div>
          </div>
        </div>
        <div className="landing-hero-bottom">
          <span>ONE CONNECTED WORKSPACE</span>
          <span className="landing-hero-rule" />
          <span>PLAN BETTER. MOVE SMARTER.</span>
        </div>
      </section>

      <section className="landing-features landing-section" id="features">
        <div className="landing-section-heading">
          <span className="landing-section-kicker">THE FLEETFLOW TOOLKIT</span>
          <h2>Everything moving your fleet, <span>working together.</span></h2>
          <p>Bring your essential fleet workflows into one practical, easy-to-follow platform.</p>
        </div>
        <div className="landing-feature-grid">
          {landingFeatures.map(({ icon: Icon, title, description }, index) => (
            <article className="landing-feature-card" key={title}>
              <div className="landing-feature-icon"><Icon size={22} strokeWidth={1.9} /></div>
              <span className="landing-feature-number">0{index + 1}</span>
              <h3>{title}</h3>
              <p>{description}</p>
              <ArrowUpRight className="landing-feature-arrow" size={17} aria-hidden="true" />
            </article>
          ))}
        </div>
      </section>

      <section className="landing-benefits" id="about">
        <div className="landing-benefits-inner">
          <div className="landing-benefits-copy">
            <span className="landing-section-kicker">A BETTER VIEW OF THE BIG PICTURE</span>
            <h2>Less scattered. <span>More in motion.</span></h2>
            <p>
              FleetFlow gives logistics teams a shared operational picture, making everyday
              decisions easier to coordinate and easier to understand.
            </p>
            <Link className="landing-inline-link" to={authenticated ? "/dashboard" : "/register"}>
              Bring your operations together <ArrowRight size={17} />
            </Link>
          </div>
          <ul className="landing-benefit-list">
            {benefits.map((benefit) => (
              <li key={benefit}><CheckCircle2 size={19} /> <span>{benefit}</span></li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-main">
          <div className="landing-footer-brand">
            <Link className="landing-brand" to="/">
              <span className="landing-brand-icon"><Truck size={22} strokeWidth={2.2} /></span>
              <span>Fleet<span>Flow</span></span>
            </Link>
            <p>A connected workspace for the people and vehicles that keep logistics moving.</p>
          </div>
          <div className="landing-footer-links">
            <span>EXPLORE</span>
            <Link to="/">Home</Link>
            <a href="#features">Features</a>
            <a href="#about">About</a>
          </div>
          <div className="landing-footer-links">
            <span>YOUR WORKSPACE</span>
            <Link to="/login">Login</Link>
            <Link to="/register">Get Started</Link>
          </div>
        </div>
        <div className="landing-footer-bottom">
          <span>© {new Date().getFullYear()} FleetFlow</span>
          <span>Fleet operations, connected.</span>
        </div>
      </footer>
    </main>
  );
}

const roleLabels = {
  ADMIN: "Administrator",
  FLEET_MANAGER: "Fleet Manager",
  DISPATCHER: "Dispatcher",
  DRIVER: "Driver",
};

const navigation = [
  { label: "Dashboard", key: "dashboard", icon: LayoutDashboard },
  { label: "Driver Monitoring", key: "monitoring", icon: Activity },
  { label: "Driver Profile", key: "driver-profile", icon: CircleUser },
  { label: "Vehicles", key: "vehicles", icon: Truck },
  { label: "Drivers", key: "drivers", icon: Users },
  { label: "Driver Assignments", key: "assignments", icon: ClipboardCheck },
  { label: "Shipments", key: "shipments", icon: PackageCheck },
  { label: "Trips & Routes", key: "trips", icon: Route },
  { label: "Maintenance", key: "maintenance", icon: Wrench },
  { label: "Fuel", key: "fuel", icon: Fuel },
  { label: "Users", key: "users", icon: Users },
  { label: "Profile", key: "profile", icon: CircleUser },
];

function navigationForRole(role) {
  if (role === "ADMIN") {
    return navigation;
  }
  if (role === "DRIVER") {
    return navigation
      .filter((item) => ["dashboard", "vehicles", "assignments", "shipments", "trips", "maintenance", "driver-profile", "profile"].includes(item.key))
      .map((item) => {
        if (item.key === "vehicles") return { ...item, label: "My vehicle" };
        if (item.key === "maintenance") return { ...item, label: "My Maintenance" };
        return item;
      });
  }
  if (role === "FLEET_MANAGER") {
    return navigation.filter((item) => item.key !== "users");
  }
  return navigation.filter((item) => !["users", "fuel"].includes(item.key));
}

function passwordRequirements(password) {
  return [
    { label: "At least 8 characters", met: password.length >= 8 },
    { label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { label: "One lowercase letter", met: /[a-z]/.test(password) },
    { label: "One number", met: /\d/.test(password) },
    { label: "One special character", met: /[^A-Za-z0-9\s]/.test(password) },
    { label: "Not whitespace only", met: password.length > 0 && password.trim().length > 0 },
  ];
}

function getStoredToken() {
  return localStorage.getItem("fleetflow_token");
}

function setStoredToken(token) {
  if (token) {
    localStorage.setItem("fleetflow_token", token);
  } else {
    localStorage.removeItem("fleetflow_token");
  }
}

function authHeaders() {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function labelForRole(role) {
  return roleLabels[role] || role || "User";
}

function canManageFleet(role) {
  return role === "ADMIN" || role === "FLEET_MANAGER";
}

function StatCard({ title, value, detail, icon: Icon, tone = "blue" }) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span className={`stat-icon ${tone}`}>
          <Icon size={21} />
        </span>
        <span className="trend positive">
          <ArrowUpRight size={14} /> Current
        </span>
      </div>
      <p className="stat-title">{title}</p>
      <h2>{value ?? "—"}</h2>
      <p className="stat-detail">{detail}</p>
    </article>
  );
}

function DashboardSection({ user, stats, vehicles, drivers, loading, error, onOpenVehicleForm }) {
  const totalVehicles = stats?.total_vehicles ?? 0;
  const activeVehicles = stats?.active_vehicles ?? 0;
  const maintenanceVehicles = stats?.maintenance_vehicles ?? 0;
  const unassignedDrivers = stats?.unassigned_drivers ?? 0;
  const dashboardCopy = {
    ADMIN: "Review fleet operations and manage authorized user access.",
    FLEET_MANAGER: "Keep vehicles, assignments, and driver availability moving.",
    DISPATCHER: "Coordinate shipments, assignments, trips, and route planning.",
    DRIVER: "Your workspace shows only your linked driver profile and assigned vehicle.",
  };
  const cards = user?.role === "DRIVER"
    ? [
        { title: "Assigned vehicles", value: totalVehicles, detail: "Linked to your driver profile", icon: Truck, tone: "blue" },
        { title: "Active assignment", value: activeVehicles, detail: "Your active vehicle", icon: Gauge, tone: "purple" },
        { title: "Under maintenance", value: maintenanceVehicles, detail: "Your vehicle status", icon: Wrench, tone: "red" },
        { title: "Driver profile", value: stats?.total_drivers ?? drivers.length, detail: "Linked to your account", icon: Users, tone: "orange" },
      ]
    : [
        { title: "Total Vehicles", value: totalVehicles, detail: "Fleet registered", icon: Truck, tone: "blue" },
        { title: "Active Vehicles", value: activeVehicles, detail: "Currently active", icon: Truck, tone: "purple" },
        { title: "Vehicles in Maintenance", value: maintenanceVehicles, detail: "Awaiting service", icon: Wrench, tone: "red" },
        { title: "Unassigned Drivers", value: unassignedDrivers, detail: "Pending assignment", icon: Users, tone: "orange" },
      ];
  if (user?.role === "ADMIN") {
    cards.push({
      title: "Drivers",
      value: stats?.total_drivers ?? 0,
      detail: "Registered driver profiles",
      icon: Users,
      tone: "orange",
    }, {
      title: "System Users",
      value: stats?.total_users ?? 0,
      detail: "Registered accounts",
      icon: Users,
      tone: "purple",
    });
  }

  return (
    <>
      <section className="dashboard-welcome">
        <div>
          <p className="eyebrow">{labelForRole(user?.role)} workspace</p>
          <h1>Fleet overview</h1>
          <p>{dashboardCopy[user?.role] || "FleetFlow operations workspace."}</p>
        </div>
        {canManageFleet(user?.role) && (
          <button className="primary-button" onClick={onOpenVehicleForm}>
            <Truck size={17} /> Manage vehicles
          </button>
        )}
      </section>
      {error && <p role="status" className="api-message">{error}</p>}

      {loading ? (
        <p role="status" className="api-message">Loading FleetFlow data…</p>
      ) : (
        <>
          <section className="stats-grid">
            {cards.map((card) => <StatCard key={card.title} {...card} />)}
          </section>

          {user?.role === "DRIVER" && (
            <section className="driver-assignment panel">
              <div className="panel-heading">
                <div>
                  <h2>My assignment</h2>
                  <p>Your driver account and vehicle assignment</p>
                </div>
              </div>
              {vehicles.length > 0 ? (
                <p>
                  Vehicle <strong>{vehicles[0].registration_number}</strong> · {vehicles[0].vehicle_type} · {vehicles[0].status}
                </p>
              ) : (
                <p className="empty-state">No vehicle is assigned to your account yet. Ask your Fleet Manager or Administrator to link your driver profile and assign a vehicle.</p>
              )}
            </section>
          )}

          {user?.role !== "DRIVER" && <section className="content-grid lower-grid">
            <article className="panel vehicles-panel">
              <div className="panel-heading">
                <div>
                  <h2>Vehicle overview</h2>
                  <p>Fleet inventory and operational status</p>
                </div>
                {canManageFleet(user?.role) && (
                  <button className="text-button" onClick={onOpenVehicleForm}>View vehicles <ArrowUpRight size={15} /></button>
                )}
              </div>

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>REGISTRATION</th>
                      <th>TYPE</th>
                      <th>STATUS</th>
                      <th>DRIVER</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vehicles.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="empty-row">No vehicles available.</td>
                      </tr>
                    ) : (
                      vehicles.slice(0, 6).map((vehicle) => (
                        <tr key={vehicle.id}>
                          <td>{vehicle.registration_number}</td>
                          <td>{vehicle.vehicle_type}</td>
                          <td>{vehicle.status}</td>
                          <td>{drivers.find((driver) => driver.id === vehicle.assigned_driver_id)?.full_name ?? (vehicle.assigned_driver_id ? `Driver #${vehicle.assigned_driver_id}` : "Unassigned")}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="panel alerts-panel">
              <div className="panel-heading">
                <div>
                  <h2>Driver roster</h2>
                  <p>Current availability snapshot</p>
                </div>
              </div>

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>License</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drivers.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="empty-row">No drivers registered.</td>
                      </tr>
                    ) : (
                      drivers.slice(0, 6).map((driver) => (
                        <tr key={driver.id}>
                          <td>{driver.full_name}</td>
                          <td>{driver.license_number}</td>
                          <td>{driver.is_available ? "Available" : "Unavailable"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>}
        </>
      )}
    </>
  );
}

function VehicleForm({ value, onChange, onSubmit, onCancel, drivers, submitting, allowEdit }) {
  return (
    <form className="page-form" onSubmit={onSubmit}>
      <div className="form-grid">
        <label>
          <span>Registration number</span>
          <input value={value.registration_number} onChange={(event) => onChange("registration_number", event.target.value)} required />
        </label>
        <label>
          <span>Vehicle type</span>
          <input value={value.vehicle_type} onChange={(event) => onChange("vehicle_type", event.target.value)} required />
        </label>
        <label>
          <span>Capacity</span>
          <input type="number" min="1" value={value.capacity} onChange={(event) => onChange("capacity", event.target.value)} required />
        </label>
        <label>
          <span>Fuel type</span>
          <input value={value.fuel_type} onChange={(event) => onChange("fuel_type", event.target.value)} required />
        </label>
        <label>
          <span>Status</span>
          <select value={value.status} onChange={(event) => onChange("status", event.target.value)}>
            <option value="IDLE">IDLE</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="MAINTENANCE">MAINTENANCE</option>
            <option value="IN_USE">IN_USE</option>
          </select>
        </label>
        <label>
          <span>Assigned driver</span>
          <select value={value.assigned_driver_id ?? ""} onChange={(event) => onChange("assigned_driver_id", event.target.value ? Number(event.target.value) : null)}>
            <option value="">Unassigned</option>
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id}>{driver.full_name}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary-button" disabled={submitting}>
          {submitting ? "Saving..." : allowEdit ? "Save changes" : "Create vehicle"}
        </button>
      </div>
    </form>
  );
}

function DriverForm({ value, onChange, onSubmit, onCancel, submitting, allowEdit, driverAccounts }) {
  return (
    <form className="page-form" onSubmit={onSubmit}>
      <div className="form-grid">
        <label>
          <span>Full name</span>
          <input value={value.full_name} onChange={(event) => onChange("full_name", event.target.value)} required />
        </label>
        <label>
          <span>License number</span>
          <input value={value.license_number} onChange={(event) => onChange("license_number", event.target.value)} required />
        </label>
        <label>
          <span>Phone</span>
          <input value={value.phone} onChange={(event) => onChange("phone", event.target.value)} />
        </label>
        <label>
          <span>Linked Driver Account ID (optional)</span>
          <select value={value.user_id ?? ""} onChange={(event) => onChange("user_id", event.target.value ? Number(event.target.value) : null)}>
            <option value="">No account linked</option>
            {driverAccounts.map((account) => (
              <option key={account.id} value={account.id}>{account.full_name || account.email} · #{account.id}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Available</span>
          <select value={value.is_available} onChange={(event) => onChange("is_available", event.target.value === "true")}>
            <option value={true}>Available</option>
            <option value={false}>Unavailable</option>
          </select>
        </label>
      </div>

      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary-button" disabled={submitting}>
          {submitting ? "Saving..." : allowEdit ? "Save changes" : "Create driver"}
        </button>
      </div>
    </form>
  );
}

function VehiclesSection({ vehicles, drivers, loading, error, onRefresh, canManageFleet, userRole, focusedVehicleId, onClearVehicleFocus }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [vehicleForm, setVehicleForm] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formMessage, setFormMessage] = useState("");

  const statusOptions = ["ALL", ...new Set(vehicles.map((vehicle) => vehicle.status).filter(Boolean))];
  const typeOptions = ["ALL", ...new Set(vehicles.map((vehicle) => vehicle.vehicle_type).filter(Boolean))];

  const filteredVehicles = useMemo(() => {
    return vehicles.filter((vehicle) => {
      const matchesSearch = `${vehicle.registration_number ?? ""} ${vehicle.vehicle_type ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase());
      const matchesStatus = statusFilter === "ALL" || vehicle.status === statusFilter;
      const matchesType = typeFilter === "ALL" || vehicle.vehicle_type === typeFilter;
      const matchesFocus = focusedVehicleId == null || vehicle.id === focusedVehicleId;
      return matchesSearch && matchesStatus && matchesType && matchesFocus;
    });
  }, [vehicles, search, statusFilter, typeFilter, focusedVehicleId]);

  const openVehicleForm = (vehicle = null) => {
    if (!canManageFleet(userRole)) {
      setFormMessage("You do not have permission to create or edit vehicles.");
      return;
    }

    setFormMessage("");
    setVehicleForm(
      vehicle
        ? {
            id: vehicle.id,
            registration_number: vehicle.registration_number,
            vehicle_type: vehicle.vehicle_type,
            capacity: vehicle.capacity,
            fuel_type: vehicle.fuel_type,
            status: vehicle.status,
            assigned_driver_id: vehicle.assigned_driver_id,
          }
        : {
            registration_number: "",
            vehicle_type: "",
            capacity: "",
            fuel_type: "",
            status: "IDLE",
            assigned_driver_id: null,
          }
    );
  };

  const handleVehicleField = (field, value) => {
    setVehicleForm((current) => ({ ...current, [field]: value }));
  };

  const handleVehicleSubmit = async (event) => {
    event.preventDefault();
    if (!vehicleForm) return;

    setSubmitting(true);
    setFormMessage("");

    const payload = {
      ...vehicleForm,
      capacity: Number(vehicleForm.capacity),
    };

    try {
      if (vehicleForm.id) {
        await api.patch(`/vehicles/${vehicleForm.id}`, payload, { headers: authHeaders() });
      } else {
        await api.post("/vehicles", payload, { headers: authHeaders() });
      }
      setVehicleForm(null);
      onRefresh();
    } catch (error) {
      const detail = error.response?.data?.detail;
      setFormMessage(typeof detail === "string" ? detail : "Vehicle request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-panel">
      <div className="section-header">
        <div>
          <p className="eyebrow">Fleet vehicles</p>
          <h2>{userRole === "DRIVER" ? "My vehicle" : "Vehicle management"}</h2>
        </div>
        {canManageFleet(userRole) && (
          <button className="primary-button" onClick={() => openVehicleForm()}>+ Add vehicle</button>
        )}
        {focusedVehicleId != null && (
          <button className="secondary-button" onClick={onClearVehicleFocus}>Show all vehicles</button>
        )}
      </div>

      {error && <p className="api-message">{error}</p>}
      {formMessage && <p className="api-message">{formMessage}</p>}

      {vehicleForm && (
        <VehicleForm
          value={vehicleForm}
          onChange={handleVehicleField}
          onSubmit={handleVehicleSubmit}
          onCancel={() => setVehicleForm(null)}
          drivers={drivers}
          submitting={submitting}
          allowEdit={Boolean(vehicleForm.id)}
        />
      )}

      {userRole === "DRIVER" ? (
        <div className="table-controls">
          <button className="secondary-button" onClick={onRefresh}>Refresh assignment</button>
        </div>
      ) : (
      <div className="table-controls">
        <label className="search-box compact-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by registration or type" />
        </label>
        <label className="filter-select">
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            {statusOptions.map((status) => (
              <option key={status} value={status}>{status === "ALL" ? "All statuses" : status}</option>
            ))}
          </select>
        </label>
        <label className="filter-select">
          <span>Vehicle type</span>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            {typeOptions.map((type) => (
              <option key={type} value={type}>{type === "ALL" ? "All types" : type}</option>
            ))}
          </select>
        </label>
        <button className="secondary-button" onClick={onRefresh}>Refresh</button>
      </div>
      )}

      {loading ? (
        <p className="api-message">Loading vehicles…</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Registration</th>
                <th>Type</th>
                <th>Capacity</th>
                <th>Fuel</th>
                <th>Status</th>
                <th>Driver</th>
                {canManageFleet(userRole) && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {filteredVehicles.length === 0 ? (
                <tr>
                  <td colSpan={canManageFleet(userRole) ? 7 : 6} className="empty-row">
                    {userRole === "DRIVER"
                      ? "No vehicle is assigned to your linked Driver profile yet."
                      : "No matching vehicles."}
                  </td>
                </tr>
              ) : (
                filteredVehicles.map((vehicle) => (
                  <tr key={vehicle.id}>
                    <td>{vehicle.registration_number}</td>
                    <td>{vehicle.vehicle_type}</td>
                    <td>{vehicle.capacity}</td>
                    <td>{vehicle.fuel_type}</td>
                    <td>{vehicle.status}</td>
                    <td>{drivers.find((driver) => driver.id === vehicle.assigned_driver_id)?.full_name ?? (vehicle.assigned_driver_id ? `Driver #${vehicle.assigned_driver_id}` : "Unassigned")}</td>
                    {canManageFleet(userRole) && (
                      <td>
                        <button className="table-button" onClick={() => openVehicleForm(vehicle)}>Edit</button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DriversSection({ drivers, driverAccounts, loading, error, onRefresh, canManageFleet, userRole, onViewProfile }) {
  const [search, setSearch] = useState("");
  const [driverForm, setDriverForm] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formMessage, setFormMessage] = useState("");

  const filteredDrivers = useMemo(() => {
    return drivers.filter((driver) =>
      `${driver.full_name ?? ""} ${driver.license_number ?? ""}`.toLowerCase().includes(search.toLowerCase())
    );
  }, [drivers, search]);

  const openDriverForm = (driver = null) => {
    if (!canManageFleet(userRole)) {
      setFormMessage("You do not have permission to create or edit drivers.");
      return;
    }

    setFormMessage("");
    setDriverForm(
      driver
        ? {
            id: driver.id,
            full_name: driver.full_name,
            license_number: driver.license_number,
            phone: driver.phone ?? "",
            user_id: driver.user_id ?? "",
            is_available: driver.is_available,
          }
        : {
            full_name: "",
            license_number: "",
            phone: "",
            user_id: "",
            is_available: true,
          }
    );
  };

  const handleDriverField = (field, value) => {
    setDriverForm((current) => ({ ...current, [field]: value }));
  };

  const handleDriverSubmit = async (event) => {
    event.preventDefault();
    if (!driverForm) return;

    setSubmitting(true);
    setFormMessage("");

    try {
      const payload = { ...driverForm };
      delete payload.id;
      if (payload.user_id === "") payload.user_id = null;
      if (driverForm.id) {
        await api.patch(`/drivers/${driverForm.id}`, payload, { headers: authHeaders() });
      } else {
        await api.post("/drivers", payload, { headers: authHeaders() });
      }
      setDriverForm(null);
      onRefresh();
    } catch (error) {
      const detail = error.response?.data?.detail;
      setFormMessage(typeof detail === "string" ? detail : "Driver request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-panel">
      <div className="section-header">
        <div>
          <p className="eyebrow">Fleet drivers</p>
          <h2>Driver management</h2>
        </div>
        {canManageFleet(userRole) && (
          <button className="primary-button" onClick={() => openDriverForm()}>+ Add driver</button>
        )}
      </div>

      {error && <p className="api-message">{error}</p>}
      {formMessage && <p className="api-message">{formMessage}</p>}

      {driverForm && (
        <DriverForm
          value={driverForm}
          onChange={handleDriverField}
          onSubmit={handleDriverSubmit}
          onCancel={() => setDriverForm(null)}
          submitting={submitting}
          allowEdit={Boolean(driverForm.id)}
          driverAccounts={driverAccounts.filter((account) =>
            !drivers.some((driver) => driver.user_id === account.id && driver.id !== driverForm.id)
          )}
        />
      )}

      <div className="table-controls">
        <label className="search-box compact-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search drivers" />
        </label>
        <button className="secondary-button" onClick={onRefresh}>Refresh</button>
      </div>

      {loading ? (
        <p className="api-message">Loading drivers…</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>License</th>
                <th>Phone</th>
                <th>Available</th>
                <th>Profile</th>
                {canManageFleet(userRole) && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {filteredDrivers.length === 0 ? (
                <tr>
                  <td colSpan={canManageFleet(userRole) ? 6 : 5} className="empty-row">No matching drivers.</td>
                </tr>
              ) : (
                filteredDrivers.map((driver) => (
                  <tr key={driver.id}>
                    <td>{driver.full_name}</td>
                    <td>{driver.license_number}</td>
                    <td>{driver.phone || "—"}</td>
                    <td>{driver.is_available ? "Yes" : "No"}</td>
                    <td><button className="table-button" onClick={() => onViewProfile(driver.id)}>View profile</button></td>
                    {canManageFleet(userRole) && (
                      <td>
                        <button className="table-button" onClick={() => openDriverForm(driver)}>Edit</button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ProfileSection({ user, vehicles, drivers, onLogout }) {
  return (
    <div className="page-panel profile-panel">
      <div className="section-header">
        <div>
          <p className="eyebrow">Account</p>
          <h2>Profile</h2>
        </div>
      </div>

      <div className="profile-box">
        <div className="avatar-lg">{(user?.full_name || user?.email || "FU").slice(0, 2).toUpperCase()}</div>
        <div>
          <h3>{user?.full_name || user?.email || "FleetFlow User"}</h3>
          <p>{user?.email} · {labelForRole(user?.role)}</p>
        </div>
      </div>

      <div className="profile-grid">
        <div className="profile-stat">
          <span>Role</span>
          <strong>{labelForRole(user?.role)}</strong>
        </div>
        <div className="profile-stat">
          <span>Permissions</span>
          <strong>{canManageFleet(user?.role) ? "Fleet management enabled" : user?.role === "DISPATCHER" ? "Fleet monitoring" : "Personal driver access"}</strong>
        </div>
        <div className="profile-stat">
          <span>Access</span>
          <strong>{user?.is_active ? "Active" : "Inactive"}</strong>
        </div>
      </div>

      {user?.role === "DRIVER" && (
        <section className="driver-assignment panel">
          <h3>Driver details</h3>
          {drivers.length > 0 ? (
            <p>
              {drivers[0].full_name} · License {drivers[0].license_number} · {drivers[0].is_available ? "Available" : "Unavailable"}
            </p>
          ) : (
            <p className="empty-state">No driver profile is linked to this account yet.</p>
          )}
          {vehicles.length > 0 ? (
            <p>Assigned vehicle: <strong>{vehicles[0].registration_number}</strong></p>
          ) : (
            <p className="empty-state">No vehicle assigned.</p>
          )}
        </section>
      )}

      <button className="primary-button danger-button" onClick={onLogout}>Log out</button>
    </div>
  );
}

function UserManagementSection({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/auth/users", { headers: authHeaders() })
      .then(({ data }) => {
        if (!active) return;
        setUsers(data);
        setDrafts(Object.fromEntries(data.map((account) => [
          account.id,
          {
            role: account.role,
            is_active: account.is_active,
            approval_status: account.approval_status,
            requested_role: account.requested_role ?? "DRIVER",
          },
        ])));
        setError("");
      })
      .catch((requestError) => {
        if (!active) return;
        const detail = requestError.response?.data?.detail;
        setError(typeof detail === "string" ? detail : "Unable to load user accounts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const updateDraft = (userId, field, value) => {
    setDrafts((current) => ({
      ...current,
      [userId]: { ...current[userId], [field]: value },
    }));
  };

  const saveUser = async (userId) => {
    setSavingId(userId);
    setMessage("");
    setError("");
    try {
      const { data } = await api.patch(
        `/auth/users/${userId}`,
        drafts[userId],
        { headers: authHeaders() }
      );
      setUsers((current) => current.map((account) => account.id === userId ? data : account));
      setDrafts((current) => ({
        ...current,
        [userId]: {
          role: data.role,
          is_active: data.is_active,
          approval_status: data.approval_status,
          requested_role: data.requested_role ?? "DRIVER",
        },
      }));
      setMessage(`Saved account changes for ${data.email}.`);
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Could not save account changes.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="page-panel">
      <div className="section-header">
        <div>
          <p className="eyebrow">Administrator tools</p>
          <h2>User access</h2>
          <p>Review pending applicants, confirm requested roles, and approve or reject access before users can sign in.</p>
        </div>
      </div>
      {message && <p role="status" className="api-message success-message">{message}</p>}
      {error && <p role="alert" className="api-message error-message">{error}</p>}
      {loading ? (
        <p role="status" className="api-message">Loading accounts…</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Account</th><th>Role</th><th>Requested role</th><th>Approval</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {users.map((account) => {
                const draft = drafts[account.id] || {
                  role: account.role,
                  is_active: account.is_active,
                  approval_status: account.approval_status,
                  requested_role: account.requested_role ?? "DRIVER",
                };
                const isCurrentUser = account.id === currentUser.id;
                return (
                  <tr key={account.id}>
                    <td>
                      <strong>{account.full_name || account.email}</strong>
                      <span className="table-subtext">{account.email} · ID {account.id}</span>
                    </td>
                    <td>
                      <select value={draft.role} onChange={(event) => updateDraft(account.id, "role", event.target.value)}>
                        {["ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"].map((role) => (
                          <option key={role} value={role}>{labelForRole(role)}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select value={draft.requested_role ?? "DRIVER"} onChange={(event) => updateDraft(account.id, "requested_role", event.target.value)}>
                        {["DRIVER", "DISPATCHER", "FLEET_MANAGER"].map((role) => (
                          <option key={role} value={role}>{labelForRole(role)}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select value={draft.approval_status} onChange={(event) => updateDraft(account.id, "approval_status", event.target.value)}>
                        {["PENDING", "APPROVED", "REJECTED"].map((status) => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <label className="status-toggle">
                        <input
                          type="checkbox"
                          checked={draft.is_active}
                          onChange={(event) => updateDraft(account.id, "is_active", event.target.checked)}
                        />
                        Active
                      </label>
                    </td>
                    <td>
                      <button
                        className="table-button"
                        onClick={() => saveUser(account.id)}
                        disabled={savingId === account.id || isCurrentUser}
                        title={isCurrentUser ? "Your own Administrator access cannot be changed here." : ""}
                      >
                        {savingId === account.id ? "Saving…" : "Save"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && <tr><td colSpan={6} className="empty-row">No accounts found.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function AuthScreen({ onLogin, notice = "", initialMode = "login" }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [requestedRole, setRequestedRole] = useState("DRIVER");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const requirements = passwordRequirements(password);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    setFieldErrors({});

    const normalizedEmail = email.trim();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setFieldErrors({ email: "Enter a valid email address." });
      return;
    }
    if (mode === "register" && fullName.trim().length < 2) {
      setFieldErrors({ fullName: "Enter your full name." });
      return;
    }
    if (mode === "register" && !["FLEET_MANAGER", "DISPATCHER", "DRIVER"].includes(requestedRole)) {
      setFieldErrors({ requestedRole: "Administrator accounts can only be created by an authorized administrator." });
      return;
    }
    if (!password) {
      setFieldErrors({ password: "Enter your password." });
      return;
    }
    if (mode === "register" && requirements.some((requirement) => !requirement.met)) {
      setFieldErrors({ password: "Meet all password requirements before registering." });
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      setFieldErrors({ confirmPassword: "Passwords do not match." });
      return;
    }

    setLoading(true);
    try {
      if (mode === "register") {
        await api.post("/auth/register", {
          full_name: fullName.trim(),
          email: normalizedEmail,
          requested_role: requestedRole,
          password,
          confirm_password: confirmPassword,
        });
        navigate("/login", {
          state: {
            notice: `Your ${labelForRole(requestedRole)} registration request was submitted. Sign-in is available after administrator approval.`,
          },
        });
        setFullName("");
        setEmail("");
        setRequestedRole("DRIVER");
        setPassword("");
        setConfirmPassword("");
        return;
      }

      const formData = new URLSearchParams();
      formData.append("username", normalizedEmail);
      formData.append("password", password);
      const response = await api.post("/auth/login", formData, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      });
      setStoredToken(response.data.access_token);
      onLogin();
    } catch (requestError) {
      const status = requestError.response?.status;
      const detail = requestError.response?.data?.detail;
      if (Array.isArray(detail)) {
        const errors = {};
        detail.forEach((item) => {
          const field = item.loc?.at(-1);
          if (field) {
            const formField = {
              full_name: "fullName",
              requested_role: "requestedRole",
            }[field] || field;
            errors[formField] = item.msg;
          }
        });
        setFieldErrors(errors);
        setMessage("Please review the highlighted fields.");
      } else if (status === 401) {
        setMessage("Incorrect email or password.");
      } else if (status === 409) {
        setFieldErrors({ email: typeof detail === "string" ? detail : "This email is already registered." });
      } else if (status) {
        setMessage(typeof detail === "string" ? detail : `The server returned an error (${status}).`);
      } else if (requestError.code === "ECONNABORTED") {
        setMessage("The FleetFlow API did not respond in time. Check the backend connection and try again.");
      } else {
        setMessage("Cannot reach the FleetFlow API. Check the configured API address and backend availability.");
      }
    } finally {
      setLoading(false);
    }
  }

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setMessage("");
    setFieldErrors({});
    navigate(nextMode === "register" ? "/register" : "/login");
  };

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="brand-panel">
          <div className="brand-mark large-brand-mark"><Truck size={28} /></div>
          <div className="brand-copy">
            <span className="eyebrow text-white">Operations control</span>
            <h1>FleetFlow</h1>
            <p>Coordinate vehicles, drivers, and logistics workflows from one modern control center.</p>
          </div>
          <div className="route-visual" aria-hidden="true">
            <div className="route-visual-heading">
              <span>FLEET NETWORK</span>
              <span className="route-live"><i /> CONTROL CENTER</span>
            </div>
            <div className="route-map">
              <span className="route-label route-start">NORTH HUB</span>
              <span className="route-label route-end">SOUTH DEPOT</span>
              <span className="route-dot route-dot-start" />
              <span className="route-dot route-dot-end" />
              <span className="route-path" />
              <span className="route-truck"><Truck size={26} /></span>
              <span className="route-pin"><MapPinned size={20} /></span>
              <div className="route-info">
                <strong>Fleet operations</strong>
                <span>Vehicles · Drivers · Assignments</span>
              </div>
            </div>
          </div>
          <div className="feature-list">
            <div className="feature-item"><MapPinned size={18} /><span>Fleet and driver visibility</span></div>
            <div className="feature-item"><Gauge size={18} /><span>Operational KPIs from live records</span></div>
            <div className="feature-item"><CheckCircle2 size={18} /><span>Backend-enforced role access</span></div>
          </div>
          <p className="role-awareness">
            Choose the role you are requesting. An Administrator must approve your account before you can sign in.
          </p>
        </div>

        <div className={`auth-card ${mode === "register" ? "register-auth-card" : ""}`}>
          <div className="auth-header">
            <div>
              <p className="eyebrow">Welcome</p>
              <h2>{mode === "login" ? "Sign in" : "Create account"}</h2>
            </div>
            <div className="auth-badge">Secure access</div>
          </div>
          <Link className="auth-home-link" to="/">← Back to FleetFlow home</Link>

          <div className="auth-tabs">
            <button className={mode === "login" ? "tab active" : "tab"} onClick={() => changeMode("login")} type="button">Login</button>
            <button className={mode === "register" ? "tab active" : "tab"} onClick={() => changeMode("register")} type="button">Register</button>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === "register" && (
              <label className="auth-field">
                <span>Full name</span>
                <div className="input-shell">
                  <CircleUser size={16} className="field-icon" />
                  <input value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" placeholder="Your full name" aria-invalid={Boolean(fieldErrors.fullName)} required />
                </div>
                {fieldErrors.fullName && <small className="field-error" role="alert">{fieldErrors.fullName}</small>}
              </label>
            )}
            <label className="auth-field">
              <span>Email</span>
              <div className="input-shell">
                <Mail size={16} className="field-icon" />
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="name@fleetflow.io" aria-invalid={Boolean(fieldErrors.email)} required />
              </div>
              {fieldErrors.email && <small className="field-error" role="alert">{fieldErrors.email}</small>}
            </label>

            {mode === "register" && (
              <label className="auth-field">
                <span>Register as</span>
                <div className="input-shell role-select-shell">
                  <select
                    aria-label="Register as"
                    value={requestedRole}
                    onChange={(event) => setRequestedRole(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.requestedRole)}
                  >
                    <option value="ADMIN" disabled>Administrator (ADMIN)</option>
                    <option value="FLEET_MANAGER">Fleet Manager (FLEET_MANAGER)</option>
                    <option value="DISPATCHER">Dispatcher (DISPATCHER)</option>
                    <option value="DRIVER">Driver (DRIVER)</option>
                  </select>
                </div>
                <small className="role-registration-note">
                  Administrator accounts can only be provisioned by an authorized administrator.
                </small>
                {fieldErrors.requestedRole && <small className="field-error" role="alert">{fieldErrors.requestedRole}</small>}
              </label>
            )}

            <label className="auth-field">
              <span>Password</span>
              <div className="input-shell">
                <LockKeyhole size={16} className="field-icon" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder={mode === "login" ? "Enter your password" : "Create a secure password"}
                  aria-invalid={Boolean(fieldErrors.password)}
                  required
                />
                <button type="button" className="visibility-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {fieldErrors.password && <small className="field-error" role="alert">{fieldErrors.password}</small>}
            </label>

            {mode === "register" && (
              <>
                <div className="password-checklist" aria-live="polite">
                  <strong>Password requirements</strong>
                  {requirements.map((requirement) => (
                    <span className={requirement.met ? "requirement met" : "requirement"} key={requirement.label}>
                      <CheckCircle2 size={14} /> {requirement.label}
                    </span>
                  ))}
                </div>
                <label className="auth-field">
                  <span>Confirm password</span>
                  <div className="input-shell">
                    <LockKeyhole size={16} className="field-icon" />
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      autoComplete="new-password"
                      placeholder="Repeat your password"
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      required
                    />
                    <button type="button" className="visibility-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}>
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword && <small className="field-error" role="alert">{fieldErrors.confirmPassword}</small>}
                </label>
              </>
            )}

            {(message || notice) && <p role={message ? "alert" : "status"} className="api-message">{message || notice}</p>}
            <button type="submit" className="primary-button auth-submit" disabled={loading}>
              {loading ? "Please wait..." : mode === "login" ? "Log in" : "Create account"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getStoredToken()));
  const [user, setUser] = useState(null);
  const [view, setView] = useState("dashboard");
  const [driverProfileId, setDriverProfileId] = useState("");
  const [focusedVehicleId, setFocusedVehicleId] = useState(null);
  const [stats, setStats] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [driverAccounts, setDriverAccounts] = useState([]);
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));
  const [error, setError] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const sessionLoadToken = useRef(null);

  const currentRole = user?.role;

  const loadData = async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setIsAuthenticated(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    const isCurrentSession = () => getStoredToken() === token;

    try {
      const meResponse = await api.get("/auth/me", { headers: authHeaders() });
      if (!isCurrentSession()) {
        return;
      }
      setUser(meResponse.data);
      setIsAuthenticated(true);

      const isFleetManager = ["ADMIN", "FLEET_MANAGER"].includes(meResponse.data.role);
      const localDayStart = new Date();
      localDayStart.setHours(0, 0, 0, 0);
      const localDayEnd = new Date(localDayStart);
      localDayEnd.setDate(localDayEnd.getDate() + 1);
      const [statsResponse, vehiclesResponse, driversResponse, accountsResponse] = await Promise.all([
        api.get("/dashboard/stats", {
          headers: authHeaders(),
          params: {
            timezone_offset_minutes: new Date().getTimezoneOffset(),
            timezone_name: Intl.DateTimeFormat().resolvedOptions().timeZone,
            local_day_start: localDayStart.toISOString(),
            local_day_end: localDayEnd.toISOString(),
          },
        }),
        api.get("/vehicles", { headers: authHeaders() }),
        api.get("/drivers", { headers: authHeaders() }),
        isFleetManager
          ? api.get("/drivers/accounts", { headers: authHeaders() })
          : Promise.resolve({ data: [] }),
      ]);

      if (!isCurrentSession()) {
        return;
      }
      setStats(statsResponse.data);
      setVehicles(Array.isArray(vehiclesResponse.data) ? vehiclesResponse.data : []);
      setDrivers(Array.isArray(driversResponse.data) ? driversResponse.data : []);
      setDriverAccounts(Array.isArray(accountsResponse.data) ? accountsResponse.data : []);
    } catch (requestError) {
      if (!isCurrentSession()) {
        return;
      }
      if (requestError.response?.status === 401) {
        setStoredToken(null);
        setUser(null);
        setIsAuthenticated(false);
        setError("Your session expired or is invalid. Please sign in again.");
      } else {
        setError(
          requestError.code === "ECONNABORTED"
            ? "The FleetFlow API did not respond in time. Check the backend connection and try again."
            : requestError.response
            ? "Fleet data could not be loaded. Use Refresh to try again."
            : "Cannot reach the FleetFlow API. Check that the backend is running."
        );
      }
    } finally {
      if (isCurrentSession()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!isAuthenticated) {
      sessionLoadToken.current = null;
      return;
    }
    const token = getStoredToken();
    if (!token || sessionLoadToken.current === token) {
      return;
    }
    sessionLoadToken.current = token;
    loadData();
  }, [isAuthenticated]);

  useEffect(() => {
    const onUnauthorized = () => {
      sessionLoadToken.current = null;
      setUser(null);
      setIsAuthenticated(false);
      setView("dashboard");
      setLoading(false);
      setError("Your session expired. Please sign in again.");
    };
    window.addEventListener("fleetflow:unauthorized", onUnauthorized);
    return () => window.removeEventListener("fleetflow:unauthorized", onUnauthorized);
  }, []);

  const logout = () => {
    setStoredToken(null);
    sessionLoadToken.current = null;
    setUser(null);
    setIsAuthenticated(false);
    setView("dashboard");
    setLoading(false);
    setError("");
    navigate("/");
  };

  const roleDisplay = labelForRole(currentRole);
  const roleNavigation = navigationForRole(currentRole);
  const handleLogin = () => {
    const token = getStoredToken();
    setError("");
    setView("dashboard");
    sessionLoadToken.current = token;
    setIsAuthenticated(true);
    navigate("/dashboard");
    if (token) {
      loadData();
    }
  };

  const renderPage = () => {
    if (!user) {
      return <AuthScreen onLogin={handleLogin} notice={error} />;
    }

    if (view === "dashboard") {
      if (currentRole === "ADMIN") {
        return (
          <Suspense fallback={<p className="api-message" role="status">Loading Administrator dashboard…</p>}>
            <AdminDashboard
              stats={stats}
              vehicles={vehicles}
              drivers={drivers}
              loading={loading}
              error={error}
              onRefresh={loadData}
              onNavigate={setView}
            />
          </Suspense>
        );
      }
      if (currentRole === "FLEET_MANAGER") {
        return (
          <Suspense fallback={<p className="api-message" role="status">Loading Fleet Manager dashboard…</p>}>
            <FleetManagerDashboard
              stats={stats}
              vehicles={vehicles}
              drivers={drivers}
              loading={loading}
              error={error}
              onRefresh={loadData}
              onNavigate={setView}
            />
          </Suspense>
        );
      }
      if (currentRole === "DISPATCHER") {
        return (
          <Suspense fallback={<p className="api-message" role="status">Loading Dispatcher dashboard…</p>}>
            <DispatcherDashboard
              stats={stats}
              vehicles={vehicles}
              drivers={drivers}
              loading={loading}
              error={error}
              onRefresh={loadData}
              onNavigate={setView}
            />
          </Suspense>
        );
      }
      if (currentRole === "DRIVER") {
        return (
          <Suspense fallback={<p className="api-message" role="status">Loading your driver dashboard…</p>}>
            <DriverDashboard
              stats={stats}
              vehicles={vehicles}
              onNavigate={setView}
            />
          </Suspense>
        );
      }
      return (
        <DashboardSection
          user={user}
          stats={stats}
          vehicles={vehicles}
          drivers={drivers}
          loading={loading}
          error={error}
          onOpenVehicleForm={() => setView("vehicles")}
        />
      );
    }

    if (view === "vehicles") {
      return (
        <VehiclesSection
          vehicles={vehicles}
          drivers={drivers}
          loading={loading}
          error={error}
          onRefresh={loadData}
          canManageFleet={canManageFleet}
          userRole={currentRole}
          focusedVehicleId={focusedVehicleId}
          onClearVehicleFocus={() => setFocusedVehicleId(null)}
        />
      );
    }

    if (view === "drivers") {
      return (
        <DriversSection
          drivers={drivers}
          driverAccounts={driverAccounts}
          loading={loading}
          error={error}
          onRefresh={loadData}
          canManageFleet={canManageFleet}
          userRole={currentRole}
          onViewProfile={(driverId) => {
            setDriverProfileId(String(driverId));
            setView("driver-profile");
          }}
        />
      );
    }

    if (view === "assignments") {
      return <DriverAssignment user={user} />;
    }

    if (
      view === "monitoring" &&
      ["ADMIN", "FLEET_MANAGER", "DISPATCHER"].includes(currentRole)
    ) {
      return <DriverMonitoring user={user} stats={stats} />;
    }

    if (
      view === "driver-profile" &&
      ["ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"].includes(currentRole)
    ) {
      return (
        <DriverProfile
          user={user}
          initialDriverId={driverProfileId}
          onBack={() => setView("drivers")}
          onOpenVehicle={(vehicleId) => {
            setFocusedVehicleId(vehicleId);
            setView("vehicles");
          }}
        />
      );
    }

    if (view === "shipments" || view === "trips") {
      return (
        <OperationsSection
          section={view}
          user={user}
          drivers={drivers}
          vehicles={vehicles}
        />
      );
    }

    if (
      view === "maintenance" &&
      ["ADMIN", "FLEET_MANAGER", "DISPATCHER", "DRIVER"].includes(currentRole)
    ) {
      return <MaintenanceSection vehicles={vehicles} user={user} onRefresh={loadData} />;
    }

    if (view === "fuel" && ["ADMIN", "FLEET_MANAGER"].includes(currentRole)) {
      return <FuelSection vehicles={vehicles} />;
    }

    if (view === "profile") {
      return <ProfileSection user={user} vehicles={vehicles} drivers={drivers} onLogout={logout} />;
    }

    if (view === "users" && currentRole === "ADMIN") {
      return <UserManagementSection currentUser={user} />;
    }

    return <div className="page-panel"><h2>Page not found</h2></div>;
  };

  if (location.pathname === "/") {
    return <LandingPage authenticated={isAuthenticated && Boolean(user)} />;
  }

  if (location.pathname === "/login" || location.pathname === "/register") {
    return (
      <AuthScreen
        key={location.pathname}
        onLogin={handleLogin}
        notice={location.state?.notice || error}
        initialMode={location.pathname === "/register" ? "register" : "login"}
      />
    );
  }

  if (location.pathname !== "/dashboard") {
    return <LandingPage authenticated={isAuthenticated && Boolean(user)} />;
  }

  if (!isAuthenticated) {
    return <AuthScreen onLogin={handleLogin} notice={error} initialMode="login" />;
  }

  if (loading && !user) {
    return <main className="session-restoring" role="status">Restoring your FleetFlow session…</main>;
  }

  if (!user) {
    return <AuthScreen onLogin={handleLogin} notice={error} initialMode="login" />;
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Truck size={25} /></div>
          <div>
            <h1>FleetFlow</h1>
            <span>LOGISTICS PLATFORM</span>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <div className="nav-list">
          {roleNavigation.map(({ label, key, icon: Icon }) => (
            <button
              key={key}
              className={`nav-item ${view === key ? "active" : ""}`}
              onClick={() => {
                if (key === "vehicles") setFocusedVehicleId(null);
                setView(key);
                setMobileMenu(false);
              }}
            >
              <Icon size={19} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><ShieldAlert size={19} /></div>
            <strong>Role access</strong>
            <p>{roleDisplay}</p>
          </div>

          <button className="nav-item danger-nav" onClick={logout}>
            <LogOut size={19} />
            <span>Logout</span>
          </button>

          <div className="profile">
            <div className="avatar">{(user?.full_name || user?.email || "FU").slice(0, 2).toUpperCase()}</div>
            <div className="profile-info">
              <strong>{user?.full_name || user?.email || "FleetFlow User"}</strong>
              <span>{roleDisplay}</span>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu-button" onClick={() => setMobileMenu((value) => !value)} aria-label="Toggle navigation">
            <Menu size={22} />
          </button>

          <div className="breadcrumb">
            Workspace <span>/</span> <strong>{roleNavigation.find((item) => item.key === view)?.label || "Dashboard"}</strong>
          </div>

          <div className="topbar-actions">
            <button className="icon-button" aria-label="Refresh data" onClick={loadData}>
              <RefreshCcw size={18} />
            </button>
            <button className="topbar-logout" onClick={logout}><LogOut size={16} /> Log out</button>
          </div>
        </header>

        <div className="page-content">{renderPage()}</div>
      </main>
    </div>
  );
}
