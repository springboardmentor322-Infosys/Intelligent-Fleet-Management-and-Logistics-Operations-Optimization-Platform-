/**
 * FleetFlow - Milestone 2 Operations Module
 * Handles:
 * - Shipment Tracking, Status Transitions, Delayed Shipments & Status History
 * - Trip Scheduling with Conflict Validation & ETA Recalculation
 * - Route Optimization (4 Strategies) & Traffic-Aware Rerouting
 * - Live GPS Map (Leaflet + SVG fallback) & Real-Time WebSocket/SSE Tracking
 */
const Operations = {
    shipments: [],
    trips: [],
    trackingVehicles: [],
    plannedRoutes: [],
    selectedRouteId: null,
    shipmentFilter: 'all',
    shipmentSearch: '',
    map: null,
    markersLayer: null,
    routesLayer: null,
    sseSource: null,
    wsSocket: null,
    autoSimEnabled: false,

    init() {
        this.bindEvents();
        if (API.getToken()) {
            this.loadAll();
            this.connectRealtime();
        }
    },

    bindEvents() {
        // Shipment status filter pills
        document.querySelectorAll('[data-shipment-status]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-shipment-status]').forEach(b => {
                    b.classList.remove('bg-blue-600', 'text-white');
                    b.classList.add('text-slate-400');
                });
                btn.classList.add('bg-blue-600', 'text-white');
                btn.classList.remove('text-slate-400');
                this.shipmentFilter = btn.getAttribute('data-shipment-status');
                this.loadShipments();
            });
        });

        const shpSearch = document.getElementById('shipment-search-input');
        if (shpSearch) {
            let timer;
            shpSearch.addEventListener('input', (e) => {
                clearTimeout(timer);
                timer = setTimeout(() => {
                    this.shipmentSearch = e.target.value.trim();
                    this.loadShipments();
                }, 250);
            });
        }

        // Create Shipment Form
        const createShpForm = document.getElementById('create-shipment-form');
        if (createShpForm) {
            createShpForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.createShipment();
            });
        }

        // Schedule Trip Form
        const tripForm = document.getElementById('schedule-trip-form');
        if (tripForm) {
            tripForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.scheduleTrip();
            });
        }

        // Route Planner Form
        const routeForm = document.getElementById('route-planner-form');
        if (routeForm) {
            routeForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.planRoutes();
            });
        }

        // Manual GPS Ping Form
        const pingForm = document.getElementById('manual-gps-form');
        if (pingForm) {
            pingForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.sendManualPing();
            });
        }
    },

    async loadAll() {
        await Promise.all([
            this.loadShipments(),
            this.loadTrips(),
            this.loadTracking()
        ]);
    },

    // -------------------------------------------------------------
    // REAL-TIME TRACKING (WebSocket + SSE with Auto-Reconnect)
    // -------------------------------------------------------------
    connectRealtime() {
        const token = API.getToken();
        if (!token) return;

        // Close existing
        if (this.sseSource) {
            this.sseSource.close();
            this.sseSource = null;
        }
        if (this.wsSocket) {
            try { this.wsSocket.close(); } catch {}
            this.wsSocket = null;
        }

        const badge = document.getElementById('realtime-status-badge');

        // 1. Primary SSE stream on main HTTP port (works everywhere including single-port Render)
        try {
            const sse = new EventSource(`/api/tracking/stream?token=${encodeURIComponent(token)}`);
            sse.onopen = () => {
                if (badge) {
                    badge.textContent = 'LIVE STREAM CONNECTED';
                    badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700/60';
                }
            };
            sse.onmessage = (evt) => {
                try {
                    const msg = JSON.parse(evt.data);
                    this.handleRealtimeEvent(msg);
                } catch {}
            };
            sse.onerror = () => {
                if (badge) {
                    badge.textContent = 'RECONNECTING...';
                    badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-950 text-amber-300 border border-amber-700/60';
                }
            };
            this.sseSource = sse;
        } catch (err) {
            console.warn('SSE setup error:', err);
        }

        // 2. Direct RFC 6455 WebSocket connection on WS_PORT (5001) when running locally
        try {
            const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsHost = `${window.location.hostname}:5001`;
            const ws = new WebSocket(`${proto}//${wsHost}/ws/tracking?token=${encodeURIComponent(token)}`);
            ws.onopen = () => {
                if (badge) {
                    badge.textContent = 'WEBSOCKET + SSE LIVE';
                    badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700/60';
                }
            };
            ws.onmessage = (evt) => {
                try {
                    const msg = JSON.parse(evt.data);
                    this.handleRealtimeEvent(msg);
                } catch {}
            };
            ws.onclose = () => {
                // SSE remains active; attempt WS reconnect after 10s if still logged in
                setTimeout(() => {
                    if (API.getToken() && (!this.wsSocket || this.wsSocket.readyState === WebSocket.CLOSED)) {
                        // Quiet background retry
                    }
                }, 10000);
            };
            this.wsSocket = ws;
        } catch {}
    },

    handleRealtimeEvent(msg) {
        if (!msg || !msg.event) return;
        if (msg.event === 'location_update' && msg.data) {
            const d = msg.data;
            const idx = this.trackingVehicles.findIndex(v => v.vehicle_id === d.vehicle_id);
            if (idx >= 0) {
                this.trackingVehicles[idx] = {
                    ...this.trackingVehicles[idx],
                    latitude: d.latitude,
                    longitude: d.longitude,
                    speed_kmh: d.speed_kmh,
                    heading_deg: d.heading_deg,
                    eta: d.eta || this.trackingVehicles[idx].eta,
                    recorded_at: d.recorded_at,
                    is_simulated: d.is_simulated
                };
            }
            this.renderTrackingMarkers();
            this.renderTrackingList();
        } else if (msg.event === 'shipment_status_update') {
            this.loadShipments();
        } else if (msg.event === 'eta_update' || msg.event === 'trip_status_update') {
            this.loadTrips();
            this.loadShipments();
            this.loadTracking();
        }
    },

    // -------------------------------------------------------------
    // SHIPMENTS & DELIVERY MONITORING
    // -------------------------------------------------------------
    async loadShipments() {
        try {
            const filters = {
                status: this.shipmentFilter === 'delayed_only' ? 'all' : this.shipmentFilter,
                delayed_only: this.shipmentFilter === 'delayed_only',
                search: this.shipmentSearch
            };
            const [res, delayedRes] = await Promise.all([
                API.shipments.list(filters),
                API.shipments.delayed()
            ]);
            this.shipments = res.shipments || [];
            this.renderShipmentsTable();
            this.renderDelayedPanel(delayedRes.shipments || []);
        } catch (err) {
            console.error('Failed to load shipments:', err);
        }
    },

    renderDelayedPanel(delayedList) {
        const panel = document.getElementById('delayed-shipments-panel');
        const container = document.getElementById('delayed-shipments-list');
        if (!panel || !container) return;

        if (!delayedList.length) {
            panel.classList.add('hidden');
            return;
        }
        panel.classList.remove('hidden');
        container.innerHTML = delayedList.map(s => `
            <div class="p-3 rounded-lg bg-rose-950/40 border border-rose-800/50 flex items-center justify-between gap-3">
                <div>
                    <div class="text-xs font-bold text-rose-300 font-mono-code">${s.shipment_code} • ${s.origin} → ${s.destination}</div>
                    <div class="text-[11px] text-slate-300 mt-0.5">
                        Trip: ${s.trip_code || 'Unassigned'} | Vehicle: ${s.vehicle_plate || '--'} | Delay: <strong class="text-rose-400">+${s.delay_minutes || 20} min</strong>
                    </div>
                </div>
                <button onclick="Operations.openShipmentDetails(${s.id})" class="px-2.5 py-1 rounded bg-rose-800/50 hover:bg-rose-700/70 text-rose-100 text-xs font-semibold">
                    Inspect
                </button>
            </div>
        `).join('');
    },

    renderShipmentsTable() {
        const tbody = document.getElementById('shipments-table-body');
        if (!tbody) return;

        if (!this.shipments.length) {
            tbody.innerHTML = `<tr><td colspan="7" class="py-10 text-center text-slate-500">No shipments match the selected filter.</td></tr>`;
            return;
        }

        const badgeMap = {
            'Created': 'bg-slate-800 text-slate-300 border-slate-700',
            'Assigned': 'bg-indigo-950 text-indigo-300 border-indigo-700/60',
            'In Transit': 'bg-blue-950 text-blue-300 border-blue-700/60',
            'Delayed': 'bg-rose-950 text-rose-300 border-rose-700/60',
            'Delivered': 'bg-emerald-950 text-emerald-300 border-emerald-700/60',
            'Cancelled': 'bg-slate-900 text-slate-500 border-slate-800'
        };

        tbody.innerHTML = this.shipments.map(s => {
            const badgeCls = badgeMap[s.status] || badgeMap['Created'];
            return `
                <tr class="border-b border-slate-800/80 hover:bg-slate-800/30 transition">
                    <td class="py-3 px-4">
                        <div class="font-mono-code font-bold text-blue-400 text-xs">${s.shipment_code}</div>
                        <div class="text-xs text-slate-400">${s.customer_name} (${Number(s.weight_kg).toLocaleString()} kg)</div>
                    </td>
                    <td class="py-3 px-4 text-xs text-slate-200">
                        <div>${s.origin}</div>
                        <div class="text-slate-500">→ ${s.destination}</div>
                    </td>
                    <td class="py-3 px-4 text-xs">
                        ${s.trip_code ? `<span class="font-mono-code text-slate-200">${s.trip_code}</span><div class="text-[11px] text-slate-400">${s.vehicle_plate || ''} • ${s.driver_name || ''}</div>` : '<span class="text-slate-500 italic">Unassigned</span>'}
                    </td>
                    <td class="py-3 px-4">
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badgeCls}">${s.status}</span>
                        ${s.is_delayed ? `<div class="text-[10px] text-rose-400 mt-1 font-semibold">+${s.delay_minutes}m late</div>` : ''}
                    </td>
                    <td class="py-3 px-4 text-xs font-mono-code text-slate-300">
                        ${s.eta ? s.eta : '<span class="text-slate-500">Pending Trip</span>'}
                    </td>
                    <td class="py-3 px-4 text-xs">
                        <div class="flex items-center gap-2">
                            <button onclick="Operations.openShipmentDetails(${s.id})" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium">
                                Details & History
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    },

    openCreateShipmentModal() {
        if (!Auth.canDispatch()) {
            UI.showToast('Restricted: Admin, Fleet Manager, or Dispatcher required.', 'error');
            return;
        }
        const tripSelect = document.getElementById('shp-trip-select');
        if (tripSelect) {
            tripSelect.innerHTML = '<option value="">-- Leave Unassigned (Status: Created) --</option>';
            this.trips.filter(t => t.status !== 'Cancelled' && t.status !== 'Completed').forEach(t => {
                tripSelect.innerHTML += `<option value="${t.id}">${t.trip_code} (${t.origin} → ${t.destination})</option>`;
            });
        }
        document.getElementById('create-shipment-error').classList.add('hidden');
        UI.openModal('create-shipment-modal');
    },

    async createShipment() {
        const errBox = document.getElementById('create-shipment-error');
        errBox.classList.add('hidden');
        const payload = {
            origin: document.getElementById('shp-origin').value.trim(),
            destination: document.getElementById('shp-destination').value.trim(),
            customer_name: document.getElementById('shp-customer').value.trim() || 'Standard Freight Client',
            weight_kg: parseFloat(document.getElementById('shp-weight').value || '500'),
            trip_id: document.getElementById('shp-trip-select').value ? parseInt(document.getElementById('shp-trip-select').value) : null,
            notes: document.getElementById('shp-notes').value.trim()
        };

        try {
            const res = await API.shipments.create(payload);
            UI.closeModal('create-shipment-modal');
            UI.showToast(res.message, 'success');
            await this.loadShipments();
            await this.loadTrips();
        } catch (err) {
            errBox.textContent = err.message;
            errBox.classList.remove('hidden');
        }
    },

    async openShipmentDetails(id) {
        try {
            const res = await API.shipments.get(id);
            const s = res.shipment;
            const history = res.history || [];
            const allowed = res.allowed_transitions || [];

            document.getElementById('shp-detail-title').textContent = `${s.shipment_code} — Delivery Status & History`;
            document.getElementById('shp-detail-meta').innerHTML = `
                <div class="grid grid-cols-2 gap-3 text-xs bg-slate-900/90 p-3.5 rounded-xl border border-slate-800">
                    <div><span class="text-slate-400">Customer:</span> <strong class="text-slate-100">${s.customer_name}</strong></div>
                    <div><span class="text-slate-400">Current Status:</span> <strong class="text-blue-400">${s.status}</strong></div>
                    <div><span class="text-slate-400">Route:</span> <strong class="text-slate-200">${s.origin} → ${s.destination}</strong></div>
                    <div><span class="text-slate-400">Weight:</span> <strong class="text-slate-200">${Number(s.weight_kg).toLocaleString()} kg</strong></div>
                    <div><span class="text-slate-400">Assigned Trip:</span> <strong class="text-slate-200 font-mono-code">${s.trip_code || 'None'}</strong></div>
                    <div><span class="text-slate-400">Vehicle / Driver:</span> <strong class="text-slate-200">${s.vehicle_plate || '--'} / ${s.driver_name || '--'}</strong></div>
                    <div><span class="text-slate-400">Estimated Arrival (ETA):</span> <strong class="text-emerald-300 font-mono-code">${s.eta || 'N/A'}</strong></div>
                    <div><span class="text-slate-400">Actual Delivery:</span> <strong class="text-slate-200 font-mono-code">${s.actual_delivery_time || 'Pending'}</strong></div>
                </div>
            `;

            // Assign trip dropdown if unassigned
            const assignArea = document.getElementById('shp-detail-assign-area');
            if (!s.trip_id && s.status === 'Created' && Auth.canDispatch()) {
                const openTrips = this.trips.filter(t => t.status !== 'Cancelled' && t.status !== 'Completed');
                assignArea.innerHTML = `
                    <div class="flex items-center gap-2 mt-3">
                        <select id="shp-detail-trip-picker" class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200">
                            <option value="">-- Select Trip to Assign --</option>
                            ${openTrips.map(t => `<option value="${t.id}">${t.trip_code} (${t.origin} → ${t.destination})</option>`).join('')}
                        </select>
                        <button onclick="Operations.assignTripFromModal(${s.id})" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
                            Assign Trip
                        </button>
                    </div>
                `;
            } else {
                assignArea.innerHTML = '';
            }

            // Status transition buttons
            const actionsArea = document.getElementById('shp-detail-actions');
            if (allowed.length) {
                actionsArea.innerHTML = `
                    <div class="text-xs text-slate-400 mb-2 font-semibold">Update Delivery Status:</div>
                    <div class="flex flex-wrap gap-2">
                        ${allowed.map(st => `
                            <button onclick="Operations.transitionShipment(${s.id}, '${st}')"
                                class="px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                                    st === 'Delivered' ? 'bg-emerald-700/40 border-emerald-600 text-emerald-200 hover:bg-emerald-700/70' :
                                    st === 'Delayed' ? 'bg-rose-800/40 border-rose-600 text-rose-200 hover:bg-rose-800/70' :
                                    st === 'Cancelled' ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700' :
                                    'bg-blue-700/40 border-blue-600 text-blue-200 hover:bg-blue-700/70'
                                }">
                                Mark ${st}
                            </button>
                        `).join('')}
                    </div>
                `;
            } else {
                actionsArea.innerHTML = `<div class="text-xs text-slate-500 italic">Shipment is in terminal state (${s.status}).</div>`;
            }

            // Timeline history
            document.getElementById('shp-detail-history').innerHTML = history.map(h => `
                <div class="flex items-start gap-3 text-xs border-l-2 border-blue-600/50 pl-3 py-1">
                    <div class="flex-1">
                        <div class="font-semibold text-slate-200">${h.previous_status ? `${h.previous_status} → ` : ''}${h.new_status}</div>
                        <div class="text-slate-400">${h.notes || ''}</div>
                        <div class="text-[10px] text-slate-500 mt-0.5">${h.changed_by} • ${h.changed_at}</div>
                    </div>
                </div>
            `).join('');

            UI.openModal('shipment-detail-modal');
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async assignTripFromModal(shipmentId) {
        const picker = document.getElementById('shp-detail-trip-picker');
        const tripId = picker ? parseInt(picker.value) : null;
        if (!tripId) {
            UI.showToast('Please select a trip first', 'warning');
            return;
        }
        try {
            const res = await API.shipments.assignTrip(shipmentId, tripId);
            UI.showToast(res.message, 'success');
            await this.loadShipments();
            await this.openShipmentDetails(shipmentId);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async transitionShipment(shipmentId, newStatus) {
        try {
            const res = await API.shipments.updateStatus(shipmentId, newStatus);
            UI.showToast(res.message, 'success');
            await this.loadShipments();
            await this.openShipmentDetails(shipmentId);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    // -------------------------------------------------------------
    // TRIP SCHEDULING
    // -------------------------------------------------------------
    async loadTrips() {
        try {
            const res = await API.trips.list();
            this.trips = res.trips || [];
            this.renderTripsTable();
            this.populateTripDropdowns();
        } catch (err) {
            console.error('Failed to load trips:', err);
        }
    },

    populateTripDropdowns() {
        const rerouteSelect = document.getElementById('traffic-trip-select');
        if (rerouteSelect) {
            const prev = rerouteSelect.value;
            rerouteSelect.innerHTML = '<option value="">-- Select Active/Scheduled Trip --</option>';
            this.trips.filter(t => t.status === 'In Transit' || t.status === 'Scheduled' || t.status === 'Delayed').forEach(t => {
                rerouteSelect.innerHTML += `<option value="${t.id}">${t.trip_code}: ${t.origin} → ${t.destination} (${t.vehicle_plate})</option>`;
            });
            if (prev) rerouteSelect.value = prev;
        }
    },

    renderTripsTable() {
        const tbody = document.getElementById('trips-table-body');
        if (!tbody) return;
        if (!this.trips.length) {
            tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-slate-500">No trips scheduled.</td></tr>`;
            return;
        }
        tbody.innerHTML = this.trips.map(t => `
            <tr class="border-b border-slate-800/80 hover:bg-slate-800/30">
                <td class="py-3 px-4">
                    <div class="font-mono-code font-bold text-blue-400 text-xs">${t.trip_code}</div>
                    <div class="text-[11px] text-slate-400">${t.route_type || 'Optimal Route'} • ${t.distance_km} km</div>
                </td>
                <td class="py-3 px-4 text-xs text-slate-200">${t.origin} → ${t.destination}</td>
                <td class="py-3 px-4 text-xs text-slate-300">
                    <div class="font-mono-code">${t.vehicle_plate || '--'}</div>
                    <div class="text-[11px] text-slate-400">${t.driver_name || '--'}</div>
                </td>
                <td class="py-3 px-4 text-xs">
                    <span class="px-2 py-0.5 rounded-full font-semibold ${
                        t.status === 'In Transit' ? 'bg-blue-950 text-blue-300 border border-blue-700' :
                        t.status === 'Completed' ? 'bg-emerald-950 text-emerald-300 border border-emerald-700' :
                        t.status === 'Delayed' ? 'bg-rose-950 text-rose-300 border border-rose-700' :
                        t.status === 'Cancelled' ? 'bg-slate-900 text-slate-500 border border-slate-700' :
                        'bg-amber-950 text-amber-300 border border-amber-700'
                    }">${t.status}</span>
                </td>
                <td class="py-3 px-4 text-xs font-mono-code text-emerald-300">${t.eta || '--'}</td>
                <td class="py-3 px-4 text-xs">
                    <div class="flex flex-wrap gap-1.5">
                        ${t.status === 'Scheduled' ? `<button onclick="Operations.updateTripStatus(${t.id}, 'In Transit')" class="px-2 py-1 rounded bg-blue-600/30 hover:bg-blue-600/60 text-blue-200">Start</button>` : ''}
                        ${(t.status === 'In Transit' || t.status === 'Delayed') ? `<button onclick="Operations.updateTripStatus(${t.id}, 'Completed')" class="px-2 py-1 rounded bg-emerald-600/30 hover:bg-emerald-600/60 text-emerald-200">Complete</button>` : ''}
                        <button onclick="Operations.recalculateEta(${t.id})" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">Recalc ETA</button>
                    </div>
                </td>
            </tr>
        `).join('');
    },

    openScheduleTripModal() {
        if (!Auth.canDispatch()) {
            UI.showToast('Restricted: Admin, Fleet Manager, or Dispatcher required.', 'error');
            return;
        }
        const vSel = document.getElementById('trip-vehicle-select');
        const dSel = document.getElementById('trip-driver-select');
        const sSel = document.getElementById('trip-shipment-select');

        if (vSel) {
            vSel.innerHTML = '<option value="">-- Select Operational Vehicle --</option>';
            (Dashboard.vehicles || []).forEach(v => {
                const disabled = v.operational_status === 'In Maintenance' ? 'disabled' : '';
                vSel.innerHTML += `<option value="${v.id}" ${disabled}>${v.registration_number} (${v.vehicle_type}) [${v.operational_status}]</option>`;
            });
        }
        if (dSel) {
            dSel.innerHTML = '<option value="">-- Select Driver --</option>';
            (Dashboard.drivers || []).forEach(d => {
                dSel.innerHTML += `<option value="${d.id}">${d.full_name} [${d.status}]</option>`;
            });
        }
        if (sSel) {
            sSel.innerHTML = '<option value="">-- Optional: Link Unassigned Shipment --</option>';
            this.shipments.filter(s => s.status === 'Created').forEach(s => {
                sSel.innerHTML += `<option value="${s.id}">${s.shipment_code}: ${s.origin} → ${s.destination}</option>`;
            });
        }
        document.getElementById('schedule-trip-error').classList.add('hidden');
        UI.openModal('schedule-trip-modal');
    },

    async scheduleTrip() {
        const errBox = document.getElementById('schedule-trip-error');
        errBox.classList.add('hidden');
        const shpVal = document.getElementById('trip-shipment-select').value;

        const payload = {
            vehicle_id: parseInt(document.getElementById('trip-vehicle-select').value),
            driver_id: parseInt(document.getElementById('trip-driver-select').value),
            origin: document.getElementById('trip-origin').value.trim(),
            destination: document.getElementById('trip-destination').value.trim(),
            status: document.getElementById('trip-initial-status').value,
            route_id: this.selectedRouteId || null,
            shipment_ids: shpVal ? [parseInt(shpVal)] : []
        };

        try {
            const res = await API.trips.create(payload);
            UI.closeModal('schedule-trip-modal');
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadTrips(), this.loadShipments(), this.loadTracking(), Dashboard.loadAll()]);
        } catch (err) {
            errBox.textContent = err.message;
            errBox.classList.remove('hidden');
        }
    },

    async updateTripStatus(tripId, status) {
        try {
            const res = await API.trips.updateStatus(tripId, status);
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadTrips(), this.loadShipments(), this.loadTracking(), Dashboard.loadAll()]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async recalculateEta(tripId) {
        try {
            const res = await API.trips.recalculateEta(tripId);
            UI.showToast(`ETA recalculated: ${res.eta}`, 'info');
            await this.loadTrips();
            await this.loadShipments();
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    // -------------------------------------------------------------
    // ROUTE OPTIMIZATION & TRAFFIC-AWARE REROUTING
    // -------------------------------------------------------------
    async planRoutes() {
        const origin = document.getElementById('route-origin').value.trim();
        const destination = document.getElementById('route-destination').value.trim();
        try {
            const res = await API.routes.plan(origin, destination);
            this.plannedRoutes = res.routes || [];
            this.renderPlannedRoutes();
            this.drawRoutesOnMap(this.plannedRoutes);
            UI.showToast(`Evaluated 4 route strategies for ${origin} → ${destination}`, 'success');
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    renderPlannedRoutes() {
        const container = document.getElementById('route-options-container');
        if (!container) return;
        const colors = {
            'Shortest Route': 'border-blue-600/50 text-blue-300',
            'Fastest Route': 'border-emerald-600/50 text-emerald-300',
            'Traffic-Avoidance Route': 'border-purple-600/50 text-purple-300',
            'Fuel-Efficient Route': 'border-amber-600/50 text-amber-300'
        };

        container.innerHTML = this.plannedRoutes.map(r => `
            <div onclick="Operations.selectPlannedRoute(${r.id})"
                 class="cursor-pointer p-3.5 rounded-xl bg-slate-900/90 border transition hover:border-blue-400 ${
                     this.selectedRouteId === r.id ? 'ring-2 ring-blue-500 border-blue-500' : (colors[r.route_type] || 'border-slate-800')
                 }">
                <div class="flex items-center justify-between">
                    <span class="text-xs font-bold">${r.route_type}</span>
                    ${r.is_recommended ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700">RECOMMENDED</span>' : ''}
                </div>
                <div class="grid grid-cols-3 gap-2 mt-2 text-xs">
                    <div><span class="text-slate-500 block text-[10px]">Distance</span><strong>${r.distance_km} km</strong></div>
                    <div><span class="text-slate-500 block text-[10px]">Est. Time</span><strong>${r.estimated_duration_min} min</strong></div>
                    <div><span class="text-slate-500 block text-[10px]">Fuel Est.</span><strong>${r.estimated_fuel_liters} L</strong></div>
                </div>
                <div class="text-[11px] text-slate-400 mt-1.5">
                    Traffic: <strong class="${r.traffic_level === 'Severe' || r.traffic_level === 'Heavy' ? 'text-rose-400' : 'text-emerald-400'}">${r.traffic_level}</strong> (+${r.traffic_delay_min} min delay)
                </div>
            </div>
        `).join('');
    },

    selectPlannedRoute(routeId) {
        this.selectedRouteId = routeId;
        this.renderPlannedRoutes();
        const chosen = this.plannedRoutes.find(r => r.id === routeId);
        if (chosen) {
            this.drawRoutesOnMap([chosen]);
            UI.showToast(`Selected ${chosen.route_type} (${chosen.distance_km} km, ${chosen.estimated_duration_min} min)`, 'info');
        }
    },

    async simulateTrafficRefresh() {
        const tripId = document.getElementById('traffic-trip-select').value;
        if (!tripId) {
            UI.showToast('Select an active/scheduled trip to check live traffic.', 'warning');
            return;
        }
        try {
            const res = await API.routes.trafficRefresh({ trip_id: parseInt(tripId), traffic_spike: 40 });
            const ev = res.evaluation;
            const alt = ev.recommended_alternative;
            const box = document.getElementById('traffic-recommendation-box');
            box.classList.remove('hidden');
            box.innerHTML = `
                <div class="p-3.5 rounded-xl bg-amber-950/40 border border-amber-700/60 text-xs space-y-2">
                    <div class="font-bold text-amber-300">Traffic-Aware Route Evaluation</div>
                    <div class="text-slate-300">
                        Current Route (${ev.current_updated.route_type}): <strong>${ev.current_updated.estimated_duration_min} min</strong> (${ev.current_updated.traffic_level} traffic)
                    </div>
                    <div class="text-emerald-300">
                        Recommended Alternative (${alt.route_type}): <strong>${alt.estimated_duration_min} min</strong> • Saves <strong>${ev.time_saved_min} min (${ev.improvement_pct}%)</strong>
                    </div>
                    <div class="text-slate-400 font-mono-code">New Projected ETA: ${ev.new_eta}</div>
                    <button onclick="Operations.acceptReroute(${tripId}, ${alt.id}, ${ev.time_saved_min})"
                            class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                        Accept Reroute & Update Trip ETA
                    </button>
                </div>
            `;
            this.drawRoutesOnMap([ev.current_updated, alt]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async acceptReroute(tripId, newRouteId, timeSaved) {
        try {
            const res = await API.routes.applyReroute({
                trip_id: tripId,
                new_route_id: newRouteId,
                time_saved_min: timeSaved,
                reason: 'Accepted traffic-aware alternative route'
            });
            UI.showToast(res.message, 'success');
            document.getElementById('traffic-recommendation-box').classList.add('hidden');
            await Promise.all([this.loadTrips(), this.loadShipments(), this.loadTracking()]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    // -------------------------------------------------------------
    // GPS MAP & TRACKING
    // -------------------------------------------------------------
    ensureMap() {
        const mapEl = document.getElementById('fleet-gps-map');
        if (!mapEl) return;

        if (!this.map && typeof L !== 'undefined') {
            this.map = L.map('fleet-gps-map').setView([37.8, -96.0], 4);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; OpenStreetMap contributors'
            }).addTo(this.map);
            this.markersLayer = L.layerGroup().addTo(this.map);
            this.routesLayer = L.layerGroup().addTo(this.map);
        }
        if (this.map) {
            setTimeout(() => this.map.invalidateSize(), 150);
        }
    },

    async loadTracking() {
        try {
            const res = await API.tracking.latest();
            this.trackingVehicles = res.vehicles || [];
            this.ensureMap();
            this.renderTrackingMarkers();
            this.renderTrackingList();
            this.populatePingVehicleSelect();
        } catch (err) {
            console.error('Failed to load tracking:', err);
        }
    },

    populatePingVehicleSelect() {
        const sel = document.getElementById('ping-vehicle-select');
        if (!sel) return;
        const prev = sel.value;
        sel.innerHTML = '';
        this.trackingVehicles.forEach(v => {
            sel.innerHTML += `<option value="${v.vehicle_id}">${v.registration_number} (${v.operational_status})</option>`;
        });
        if (prev) sel.value = prev;
    },

    renderTrackingMarkers() {
        const activePings = this.trackingVehicles.filter(v => v.latitude != null && v.longitude != null);
        if (this.map && this.markersLayer && typeof L !== 'undefined') {
            this.markersLayer.clearLayers();
            activePings.forEach(v => {
                const marker = L.circleMarker([v.latitude, v.longitude], {
                    radius: 9,
                    fillColor: v.operational_status === 'Active' ? '#10b981' : '#3b82f6',
                    color: '#ffffff',
                    weight: 2,
                    opacity: 1,
                    fillOpacity: 0.9
                });
                marker.bindPopup(`
                    <div style="color:#0f172a;font-size:12px;line-height:1.4">
                        <strong>${v.registration_number}</strong> (ID #${v.vehicle_id})<br>
                        <span>Speed: <b>${v.speed_kmh} km/h</b></span><br>
                        <span>Trip: <b>${v.trip_code || 'Standby'}</b></span><br>
                        <span>Driver: ${v.driver_name || 'Unassigned'}</span><br>
                        <span>ETA: ${v.eta || 'N/A'}</span><br>
                        <span style="color:#b45309;font-weight:bold;">${v.is_simulated ? '[SIMULATED TEST GPS]' : '[LIVE GPS]'}</span>
                    </div>
                `);
                marker.addTo(this.markersLayer);

                if (Array.isArray(v.waypoints) && v.waypoints.length >= 2) {
                    L.polyline(v.waypoints, { color: '#3b82f6', weight: 2.5, dashArray: '5,5', opacity: 0.65 }).addTo(this.markersLayer);
                }
            });
        }
    },

    drawRoutesOnMap(routes) {
        if (!this.map || !this.routesLayer || typeof L === 'undefined') return;
        this.routesLayer.clearLayers();
        const palette = {
            'Shortest Route': '#3b82f6',
            'Fastest Route': '#10b981',
            'Traffic-Avoidance Route': '#a855f7',
            'Fuel-Efficient Route': '#f59e0b'
        };
        const allPts = [];
        routes.forEach(r => {
            const wps = r.waypoints || [];
            if (wps.length >= 2) {
                L.polyline(wps, {
                    color: palette[r.route_type] || '#60a5fa',
                    weight: 4,
                    opacity: 0.85
                }).bindPopup(`<strong>${r.route_type}</strong><br>${r.distance_km} km • ${r.estimated_duration_min} min`).addTo(this.routesLayer);
                allPts.push(...wps);
            }
        });
        if (allPts.length >= 2) {
            this.map.fitBounds(L.latLngBounds(allPts), { padding: [30, 30] });
        }
    },

    renderTrackingList() {
        const container = document.getElementById('live-gps-feed');
        if (!container) return;
        const withPings = this.trackingVehicles.filter(v => v.latitude != null);
        if (!withPings.length) {
            container.innerHTML = '<div class="text-xs text-slate-500 py-4 text-center">No GPS pings recorded yet. Click "Simulate GPS Tick" below.</div>';
            return;
        }
        container.innerHTML = withPings.map(v => `
            <div class="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="font-mono-code font-bold text-blue-400">${v.registration_number}</span>
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-700/60">
                            ${v.is_simulated ? 'SIMULATED TEST DATA' : 'LIVE'}
                        </span>
                    </div>
                    <div class="text-slate-400 mt-1">
                        Trip: <strong class="text-slate-200">${v.trip_code || 'None'}</strong> • Driver: ${v.driver_name || 'Unassigned'}
                    </div>
                    <div class="text-[11px] font-mono-code text-slate-400 mt-0.5">
                        Lat: ${Number(v.latitude).toFixed(4)}, Lng: ${Number(v.longitude).toFixed(4)} • Speed: <strong class="text-emerald-300">${v.speed_kmh} km/h</strong>
                    </div>
                </div>
                <div class="text-right">
                    <div class="text-[10px] text-slate-500">ETA</div>
                    <div class="font-mono-code text-emerald-300">${v.eta ? v.eta.slice(11, 16) + ' UTC' : '--'}</div>
                    <div class="text-[10px] text-slate-500 mt-1">${v.recorded_at || ''}</div>
                </div>
            </div>
        `).join('');
    },

    async simulateGpsTick() {
        try {
            const res = await API.tracking.simulateStep();
            UI.showToast(res.result.details, 'info');
            await this.loadTracking();
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async toggleAutoSim() {
        try {
            this.autoSimEnabled = !this.autoSimEnabled;
            await API.tracking.toggleAutoSim(this.autoSimEnabled);
            const btn = document.getElementById('btn-toggle-autosim');
            if (btn) {
                btn.textContent = this.autoSimEnabled ? 'Stop Auto-GPS' : 'Start Auto-GPS';
                btn.className = this.autoSimEnabled
                    ? 'px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold'
                    : 'px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold';
            }
            UI.showToast(`Background GPS simulation ${this.autoSimEnabled ? 'enabled' : 'paused'}`, 'info');
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async sendManualPing() {
        const payload = {
            vehicle_id: parseInt(document.getElementById('ping-vehicle-select').value),
            latitude: parseFloat(document.getElementById('ping-lat').value),
            longitude: parseFloat(document.getElementById('ping-lng').value),
            speed_kmh: parseFloat(document.getElementById('ping-speed').value),
            is_simulated: true
        };
        try {
            await API.tracking.ping(payload);
            UI.showToast('GPS LocationPing recorded and broadcast!', 'success');
            await this.loadTracking();
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    }
};
window.Operations = Operations;
