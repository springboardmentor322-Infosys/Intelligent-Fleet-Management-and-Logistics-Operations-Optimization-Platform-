/**
 * FleetFlow API Client (Milestones 1, 2 & 3)
 * Wraps Fetch API with JWT handling, RBAC status intercepts, and file downloads.
 */
const API = {
    TOKEN_KEY: 'fleetflow_jwt_token',
    USER_KEY: 'fleetflow_user_data',

    getToken() {
        return localStorage.getItem(this.TOKEN_KEY);
    },

    setSession(token, user) {
        localStorage.setItem(this.TOKEN_KEY, token);
        localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    },

    clearSession() {
        localStorage.removeItem(this.TOKEN_KEY);
        localStorage.removeItem(this.USER_KEY);
    },

    getCurrentUser() {
        const data = localStorage.getItem(this.USER_KEY);
        try {
            return data ? JSON.parse(data) : null;
        } catch {
            return null;
        }
    },

    async request(url, options = {}) {
        const token = this.getToken();
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const config = { ...options, headers };

        try {
            const res = await fetch(url, config);
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                if (res.status === 401) {
                    this.clearSession();
                    window.dispatchEvent(new CustomEvent('auth:expired'));
                }
                const error = new Error(data.message || data.error || `HTTP error ${res.status}`);
                error.status = res.status;
                error.data = data;
                throw error;
            }
            return data;
        } catch (err) {
            console.error(`API Error on [${url}]:`, err);
            throw err;
        }
    },

    async downloadFile(url, filename) {
        const token = this.getToken();
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
        const res = await fetch(url, { headers });
        if (!res.ok) throw new Error('Export failed');
        const blob = await res.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
    },

    auth: {
        login(identifier, password) {
            return API.request('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify({ identifier, password })
            });
        },
        register(username, email, password, full_name, role) {
            return API.request('/api/auth/register', {
                method: 'POST',
                body: JSON.stringify({ username, email, password, full_name, role })
            });
        },
        quickLogin(role) {
            return API.request('/api/auth/quick-login', {
                method: 'POST',
                body: JSON.stringify({ role })
            });
        },
        getProfile() {
            return API.request('/api/auth/profile');
        },
        getRoles() {
            return API.request('/api/auth/roles');
        }
    },

    vehicles: {
        list(filters = {}) {
            const params = new URLSearchParams();
            if (filters.status) params.append('status', filters.status);
            if (filters.type) params.append('type', filters.type);
            if (filters.search) params.append('search', filters.search);
            const query = params.toString() ? `?${params.toString()}` : '';
            return API.request(`/api/vehicles${query}`);
        },
        get(id) {
            return API.request(`/api/vehicles/${id}`);
        },
        create(vehicleData) {
            return API.request('/api/vehicles', {
                method: 'POST',
                body: JSON.stringify(vehicleData)
            });
        },
        update(id, vehicleData) {
            return API.request(`/api/vehicles/${id}`, {
                method: 'PUT',
                body: JSON.stringify(vehicleData)
            });
        },
        delete(id) {
            return API.request(`/api/vehicles/${id}`, {
                method: 'DELETE'
            });
        },
        assignDriver(vehicleId, driverId) {
            return API.request(`/api/vehicles/${vehicleId}/assign-driver`, {
                method: 'POST',
                body: JSON.stringify({ driver_id: driverId })
            });
        }
    },

    drivers: {
        list() {
            return API.request('/api/drivers');
        },
        listUnassigned() {
            return API.request('/api/drivers/unassigned');
        },
        create(driverData) {
            return API.request('/api/drivers', {
                method: 'POST',
                body: JSON.stringify(driverData)
            });
        }
    },

    stats: {
        getOverview() {
            return API.request('/api/stats/overview');
        }
    },

    // Milestone 2: Shipments
    shipments: {
        list(filters = {}) {
            const params = new URLSearchParams();
            if (filters.status) params.append('status', filters.status);
            if (filters.search) params.append('search', filters.search);
            if (filters.delayed_only) params.append('delayed_only', 'true');
            const q = params.toString() ? `?${params.toString()}` : '';
            return API.request(`/api/shipments${q}`);
        },
        delayed() {
            return API.request('/api/shipments/delayed');
        },
        get(id) {
            return API.request(`/api/shipments/${id}`);
        },
        create(payload) {
            return API.request('/api/shipments', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        assignTrip(id, tripId) {
            return API.request(`/api/shipments/${id}/assign-trip`, {
                method: 'POST',
                body: JSON.stringify({ trip_id: tripId })
            });
        },
        updateStatus(id, status, notes = '') {
            return API.request(`/api/shipments/${id}/status`, {
                method: 'PUT',
                body: JSON.stringify({ status, notes })
            });
        }
    },

    // Milestone 2: Routes
    routes: {
        list() {
            return API.request('/api/routes');
        },
        plan(origin, destination) {
            return API.request('/api/routes/plan', {
                method: 'POST',
                body: JSON.stringify({ origin, destination })
            });
        },
        trafficRefresh(payload) {
            return API.request('/api/routes/traffic-refresh', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        applyReroute(payload) {
            return API.request('/api/routes/apply-reroute', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        }
    },

    // Milestone 2: Trips
    trips: {
        list(filters = {}) {
            const params = new URLSearchParams();
            if (filters.status) params.append('status', filters.status);
            const q = params.toString() ? `?${params.toString()}` : '';
            return API.request(`/api/trips${q}`);
        },
        get(id) {
            return API.request(`/api/trips/${id}`);
        },
        create(payload) {
            return API.request('/api/trips', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        updateStatus(id, status) {
            return API.request(`/api/trips/${id}/status`, {
                method: 'PUT',
                body: JSON.stringify({ status })
            });
        },
        recalculateEta(id, remaining_duration_min = null) {
            return API.request(`/api/trips/${id}/recalculate-eta`, {
                method: 'POST',
                body: JSON.stringify({ remaining_duration_min })
            });
        }
    },

    // Milestone 2: GPS & Real-Time Tracking
    tracking: {
        latest() {
            return API.request('/api/tracking/latest');
        },
        history(vehicleId) {
            return API.request(`/api/tracking/history/${vehicleId}`);
        },
        ping(payload) {
            return API.request('/api/tracking/ping', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        simulateStep() {
            return API.request('/api/tracking/simulate-step', { method: 'POST' });
        },
        toggleAutoSim(enabled) {
            return API.request('/api/tracking/auto-simulate', {
                method: 'POST',
                body: JSON.stringify({ enabled })
            });
        }
    },

    // Milestone 3: Maintenance & Alerts
    maintenance: {
        list(filters = {}) {
            const params = new URLSearchParams();
            if (filters.vehicle_id) params.append('vehicle_id', filters.vehicle_id);
            if (filters.category) params.append('category', filters.category);
            if (filters.status) params.append('status', filters.status);
            if (filters.start_date) params.append('start_date', filters.start_date);
            if (filters.end_date) params.append('end_date', filters.end_date);
            const q = params.toString() ? `?${params.toString()}` : '';
            return API.request(`/api/maintenance${q}`);
        },
        vehicleHistory(vehicleId) {
            return API.request(`/api/maintenance/vehicle/${vehicleId}`);
        },
        create(payload) {
            return API.request('/api/maintenance', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        updateStatus(id, payload) {
            return API.request(`/api/maintenance/${id}/status`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
        },
        alerts(status = '') {
            const q = status ? `?status=${encodeURIComponent(status)}` : '';
            return API.request(`/api/maintenance/alerts${q}`);
        },
        resolveAlert(id) {
            return API.request(`/api/maintenance/alerts/${id}/resolve`, { method: 'PUT' });
        },
        exportCsv() {
            return API.downloadFile('/api/maintenance/export', 'fleetflow_maintenance_report.csv');
        }
    },

    // Milestone 3: Driver Assignments
    assignments: {
        list() {
            return API.request('/api/assignments');
        },
        create(payload) {
            return API.request('/api/assignments', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        complete(id) {
            return API.request(`/api/assignments/${id}/complete`, { method: 'PUT' });
        }
    },

    // Milestone 3: Fuel Monitoring
    fuel: {
        list(filters = {}) {
            const params = new URLSearchParams();
            if (filters.vehicle_id) params.append('vehicle_id', filters.vehicle_id);
            if (filters.fuel_type) params.append('fuel_type', filters.fuel_type);
            if (filters.start_date) params.append('start_date', filters.start_date);
            if (filters.end_date) params.append('end_date', filters.end_date);
            const q = params.toString() ? `?${params.toString()}` : '';
            return API.request(`/api/fuel${q}`);
        },
        create(payload) {
            return API.request('/api/fuel', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        },
        analytics() {
            return API.request('/api/fuel/analytics');
        },
        exportCsv() {
            return API.downloadFile('/api/fuel/export', 'fleetflow_fuel_report.csv');
        }
    },

    // Milestone 3: Analytics & Background Jobs
    analytics: {
        dashboard(filters = {}) {
            const params = new URLSearchParams();
            if (filters.start_date) params.append('start_date', filters.start_date);
            if (filters.end_date) params.append('end_date', filters.end_date);
            if (filters.vehicle_id) params.append('vehicle_id', filters.vehicle_id);
            if (filters.driver_id) params.append('driver_id', filters.driver_id);
            if (filters.trip_status) params.append('trip_status', filters.trip_status);
            const q = params.toString() ? `?${params.toString()}` : '';
            return API.request(`/api/analytics/dashboard${q}`);
        },
        jobs() {
            return API.request('/api/analytics/jobs');
        },
        runJob(job_name) {
            return API.request('/api/analytics/jobs/run', {
                method: 'POST',
                body: JSON.stringify({ job_name })
            });
        }
    }
};
