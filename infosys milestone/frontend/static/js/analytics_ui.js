/**
 * FleetFlow - Milestone 3 Maintenance, Driver Assignment, Fuel & Analytics UI
 */
const AnalyticsUI = {
    maintenanceRecords: [],
    alerts: [],
    assignments: [],
    fuelRecords: [],
    charts: {},

    init() {
        this.bindEvents();
        if (API.getToken()) {
            this.loadAll();
        }
    },

    bindEvents() {
        const maintForm = document.getElementById('schedule-maintenance-form');
        if (maintForm) {
            maintForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.saveMaintenance();
            });
        }

        const assignForm = document.getElementById('m3-driver-assign-form');
        if (assignForm) {
            assignForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.createAssignment();
            });
        }

        const fuelForm = document.getElementById('fuel-record-form');
        if (fuelForm) {
            fuelForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.saveFuelRecord();
            });
        }

        // Live fuel cost calculator preview
        ['fuel-qty', 'fuel-price'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', () => {
                    const qty = parseFloat(document.getElementById('fuel-qty').value || '0');
                    const price = parseFloat(document.getElementById('fuel-price').value || '0');
                    const preview = document.getElementById('fuel-cost-preview');
                    if (preview) {
                        preview.textContent = `$${(qty * price).toFixed(2)}`;
                    }
                });
            }
        });
    },

    async loadAll() {
        await Promise.all([
            this.loadMaintenance(),
            this.loadAssignments(),
            this.loadFuel(),
            this.loadAnalyticsDashboard(),
            this.loadJobs()
        ]);
    },

    // -------------------------------------------------------------
    // MAINTENANCE SCHEDULING, ALERTS & REPORTS
    // -------------------------------------------------------------
    async loadMaintenance() {
        try {
            const filters = {
                vehicle_id: document.getElementById('maint-filter-vehicle')?.value || '',
                category: document.getElementById('maint-filter-category')?.value || '',
                status: document.getElementById('maint-filter-status')?.value || ''
            };
            const [mRes, aRes] = await Promise.all([
                API.maintenance.list(filters),
                API.maintenance.alerts()
            ]);
            this.maintenanceRecords = mRes.records || [];
            this.alerts = aRes.alerts || [];
            this.populateMaintenanceDropdowns();
            this.renderMaintenanceSummary(mRes.total_expense || 0);
            this.renderAlerts();
            this.renderMaintenanceTable();
        } catch (err) {
            console.error('Failed to load maintenance:', err);
        }
    },

    populateMaintenanceDropdowns() {
        const vehicles = Dashboard.vehicles || [];
        const selects = [
            document.getElementById('maint-vehicle-select'),
            document.getElementById('maint-filter-vehicle'),
            document.getElementById('fuel-vehicle-select'),
            document.getElementById('fuel-filter-vehicle'),
            document.getElementById('analytics-filter-vehicle')
        ];
        selects.forEach(sel => {
            if (!sel) return;
            const prev = sel.value;
            const isFilter = sel.id.includes('filter');
            sel.innerHTML = isFilter ? '<option value="">All Vehicles</option>' : '<option value="">-- Select Vehicle --</option>';
            vehicles.forEach(v => {
                sel.innerHTML += `<option value="${v.id}">${v.registration_number} (${v.vehicle_type}) [${v.operational_status}]</option>`;
            });
            if (prev) sel.value = prev;
        });

        // Analytics driver filter
        const dFilter = document.getElementById('analytics-filter-driver');
        if (dFilter) {
            const prev = dFilter.value;
            dFilter.innerHTML = '<option value="">All Drivers</option>';
            (Dashboard.drivers || []).forEach(d => {
                dFilter.innerHTML += `<option value="${d.id}">${d.full_name}</option>`;
            });
            if (prev) dFilter.value = prev;
        }
    },

    renderMaintenanceSummary(totalExpense) {
        const totalVehicles = (Dashboard.vehicles || []).length;
        const underMaint = (Dashboard.vehicles || []).filter(v => v.operational_status === 'In Maintenance').length;
        const upcoming = this.alerts.filter(a => a.status === 'Upcoming').length;
        const overdue = this.alerts.filter(a => a.status === 'Overdue').length;

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt('m3-stat-total-vehicles', totalVehicles);
        setTxt('m3-stat-under-maint', underMaint);
        setTxt('m3-stat-upcoming', upcoming);
        setTxt('m3-stat-overdue', overdue);
        setTxt('m3-stat-maint-expense', `$${Number(totalExpense).toLocaleString(undefined, { minimumFractionDigits: 2 })}`);
    },

    renderAlerts() {
        const container = document.getElementById('maintenance-alerts-list');
        if (!container) return;
        const unresolved = this.alerts.filter(a => a.status !== 'Resolved');
        if (!unresolved.length) {
            container.innerHTML = '<div class="text-xs text-slate-500 py-3">All maintenance alerts are currently resolved.</div>';
            return;
        }
        container.innerHTML = unresolved.map(a => `
            <div class="p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                a.status === 'Overdue' ? 'bg-rose-950/40 border-rose-700/60 text-rose-200' : 'bg-amber-950/40 border-amber-700/60 text-amber-200'
            }">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="px-2 py-0.5 rounded font-bold text-[10px] ${a.status === 'Overdue' ? 'bg-rose-700 text-white' : 'bg-amber-600 text-slate-950'}">${a.status.toUpperCase()}</span>
                        <span class="font-mono-code font-bold">${a.vehicle_plate}</span>
                        <span>• ${a.category} (Due: ${a.due_date})</span>
                    </div>
                    <div class="text-slate-300 mt-1">${a.message}</div>
                </div>
                ${Auth.canWriteVehicles() ? `
                    <button onclick="AnalyticsUI.resolveAlert(${a.id})" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold whitespace-nowrap">
                        Mark Resolved
                    </button>
                ` : ''}
            </div>
        `).join('');
    },

    renderMaintenanceTable() {
        const tbody = document.getElementById('maintenance-table-body');
        if (!tbody) return;
        if (!this.maintenanceRecords.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-slate-500">No maintenance records found.</td></tr>';
            return;
        }
        const canWrite = Auth.canWriteVehicles();
        tbody.innerHTML = this.maintenanceRecords.map(m => `
            <tr class="border-b border-slate-800/80 hover:bg-slate-800/30 text-xs">
                <td class="py-3 px-4">
                    <div class="font-mono-code font-bold text-blue-400">${m.vehicle_plate}</div>
                    <div class="text-[11px] text-slate-400">${m.vehicle_type}</div>
                </td>
                <td class="py-3 px-4">
                    <div class="font-semibold text-slate-200">${m.category}</div>
                    <div class="text-[11px] text-slate-400 max-w-[220px] truncate">${m.description}</div>
                </td>
                <td class="py-3 px-4 font-mono-code text-slate-300">
                    <div>${m.scheduled_date}</div>
                    <div class="text-[11px] text-slate-500">${m.service_centre}</div>
                </td>
                <td class="py-3 px-4 font-mono-code text-slate-200">
                    $${Number(m.actual_cost || m.estimated_cost || 0).toLocaleString()}
                </td>
                <td class="py-3 px-4">
                    <span class="px-2 py-0.5 rounded-full font-semibold ${
                        m.status === 'Completed' ? 'bg-emerald-950 text-emerald-300 border border-emerald-700' :
                        m.status === 'In Progress' ? 'bg-rose-950 text-rose-300 border border-rose-700' :
                        m.status === 'Cancelled' ? 'bg-slate-900 text-slate-500 border border-slate-700' :
                        'bg-amber-950 text-amber-300 border border-amber-700'
                    }">${m.status}</span>
                </td>
                <td class="py-3 px-4">
                    <div class="flex flex-wrap gap-1.5">
                        ${canWrite && m.status === 'Scheduled' ? `<button onclick="AnalyticsUI.updateMaintenanceStatus(${m.id}, 'In Progress')" class="px-2 py-1 rounded bg-rose-700/40 hover:bg-rose-700/70 text-rose-200">Start Service</button>` : ''}
                        ${canWrite && (m.status === 'Scheduled' || m.status === 'In Progress') ? `<button onclick="AnalyticsUI.updateMaintenanceStatus(${m.id}, 'Completed')" class="px-2 py-1 rounded bg-emerald-700/40 hover:bg-emerald-700/70 text-emerald-200">Complete</button>` : ''}
                        <button onclick="AnalyticsUI.viewVehicleServiceHistory(${m.vehicle_id})" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">History</button>
                    </div>
                </td>
            </tr>
        `).join('');
    },

    openScheduleMaintenanceModal() {
        if (!Auth.canWriteVehicles()) {
            UI.showToast('Restricted: Admin or Fleet Manager required.', 'error');
            return;
        }
        this.populateMaintenanceDropdowns();
        document.getElementById('maint-date').value = new Date().toISOString().slice(0, 10);
        document.getElementById('maint-modal-error').classList.add('hidden');
        UI.openModal('schedule-maintenance-modal');
    },

    async saveMaintenance() {
        const errBox = document.getElementById('maint-modal-error');
        errBox.classList.add('hidden');
        const payload = {
            vehicle_id: parseInt(document.getElementById('maint-vehicle-select').value),
            category: document.getElementById('maint-category').value,
            description: document.getElementById('maint-description').value.trim(),
            scheduled_date: document.getElementById('maint-date').value,
            service_centre: document.getElementById('maint-centre').value.trim(),
            estimated_cost: parseFloat(document.getElementById('maint-cost').value || '0'),
            replacement_parts: document.getElementById('maint-parts').value.trim(),
            status: document.getElementById('maint-status').value,
            mark_vehicle_in_maintenance: document.getElementById('maint-status').value === 'In Progress'
        };

        try {
            const res = await API.maintenance.create(payload);
            UI.closeModal('schedule-maintenance-modal');
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadMaintenance(), Dashboard.loadAll(), this.loadAnalyticsDashboard()]);
        } catch (err) {
            errBox.textContent = err.message;
            errBox.classList.remove('hidden');
        }
    },

    async updateMaintenanceStatus(id, status) {
        try {
            const res = await API.maintenance.updateStatus(id, { status });
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadMaintenance(), Dashboard.loadAll(), this.loadAnalyticsDashboard()]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async resolveAlert(alertId) {
        try {
            const res = await API.maintenance.resolveAlert(alertId);
            UI.showToast(res.message, 'success');
            await this.loadMaintenance();
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async viewVehicleServiceHistory(vehicleId) {
        try {
            const res = await API.maintenance.vehicleHistory(vehicleId);
            const v = res.vehicle;
            document.getElementById('service-history-title').textContent = `Service History: ${v.registration_number} (${v.vehicle_type})`;
            document.getElementById('service-history-body').innerHTML = `
                <div class="text-xs text-slate-300 mb-3">
                    Total Lifetime Maintenance Expense: <strong class="text-emerald-300 font-mono-code">$${Number(res.total_cost).toLocaleString()}</strong>
                </div>
                ${(res.history || []).length ? res.history.map(h => `
                    <div class="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs space-y-1">
                        <div class="flex justify-between font-semibold">
                            <span class="text-blue-400">${h.category}</span>
                            <span class="text-slate-400">${h.scheduled_date} • ${h.status}</span>
                        </div>
                        <div class="text-slate-300">${h.description}</div>
                        <div class="text-slate-400">Centre: ${h.service_centre} | Parts: ${h.replacement_parts || 'N/A'} | Cost: $${Number(h.actual_cost || h.estimated_cost).toLocaleString()}</div>
                    </div>
                `).join('') : '<div class="text-xs text-slate-500">No service records found for this vehicle.</div>'}
            `;
            UI.openModal('service-history-modal');
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    // -------------------------------------------------------------
    // DRIVER ASSIGNMENT SYSTEM
    // -------------------------------------------------------------
    async loadAssignments() {
        try {
            const res = await API.assignments.list();
            this.assignments = res.assignments || [];
            this.populateAssignmentDropdowns();
            this.renderAssignmentsTable();
        } catch (err) {
            console.error('Failed to load assignments:', err);
        }
    },

    populateAssignmentDropdowns() {
        const dSel = document.getElementById('m3-assign-driver');
        const vSel = document.getElementById('m3-assign-vehicle');
        const tSel = document.getElementById('m3-assign-trip');

        if (dSel) {
            dSel.innerHTML = '<option value="">-- Select Available Driver --</option>';
            (Dashboard.drivers || []).forEach(d => {
                const dis = (d.status === 'On Trip' || d.status === 'Off Duty') ? 'disabled' : '';
                dSel.innerHTML += `<option value="${d.id}" ${dis}>${d.full_name} [${d.status}]</option>`;
            });
        }
        if (vSel) {
            vSel.innerHTML = '<option value="">-- Select Operational Vehicle --</option>';
            (Dashboard.vehicles || []).forEach(v => {
                const dis = v.operational_status === 'In Maintenance' ? 'disabled' : '';
                vSel.innerHTML += `<option value="${v.id}" ${dis}>${v.registration_number} (${v.vehicle_type}) [${v.operational_status}]</option>`;
            });
        }
        if (tSel) {
            tSel.innerHTML = '<option value="">-- Optional: Link Existing Trip --</option>';
            (Operations.trips || []).filter(t => t.status === 'Scheduled' || t.status === 'In Transit').forEach(t => {
                tSel.innerHTML += `<option value="${t.id}">${t.trip_code} (${t.origin} → ${t.destination})</option>`;
            });
        }
    },

    renderAssignmentsTable() {
        const tbody = document.getElementById('assignments-table-body');
        if (!tbody) return;
        if (!this.assignments.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="py-8 text-center text-slate-500">No driver assignment history recorded.</td></tr>';
            return;
        }
        const canWrite = Auth.canWriteVehicles();
        tbody.innerHTML = this.assignments.map(a => `
            <tr class="border-b border-slate-800/80 hover:bg-slate-800/30 text-xs">
                <td class="py-3 px-4">
                    <div class="font-semibold text-slate-200">${a.driver_name}</div>
                    <div class="text-[11px] text-slate-400 font-mono-code">${a.license_number}</div>
                </td>
                <td class="py-3 px-4 font-mono-code text-blue-400">${a.vehicle_plate}</td>
                <td class="py-3 px-4 text-slate-300">
                    ${a.trip_code ? `<span class="font-mono-code">${a.trip_code}</span> (${a.origin} → ${a.destination})` : '<span class="text-slate-500">General Assignment</span>'}
                </td>
                <td class="py-3 px-4">
                    <span class="px-2 py-0.5 rounded-full font-semibold ${
                        a.status === 'Active' ? 'bg-blue-950 text-blue-300 border border-blue-700' : 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                    }">${a.status}</span>
                    <div class="text-[10px] text-slate-500 mt-0.5">${a.assigned_at}</div>
                </td>
                <td class="py-3 px-4">
                    ${canWrite && a.status === 'Active' ? `
                        <button onclick="AnalyticsUI.completeAssignment(${a.id})" class="px-2.5 py-1 rounded bg-emerald-700/40 hover:bg-emerald-700/70 text-emerald-200 font-semibold">
                            Release / Complete
                        </button>
                    ` : `<span class="text-slate-500">${a.unassigned_at || 'Done'}</span>`}
                </td>
            </tr>
        `).join('');
    },

    async createAssignment() {
        if (!Auth.canWriteVehicles()) {
            UI.showToast('Restricted: Admin or Fleet Manager required.', 'error');
            return;
        }
        const tripVal = document.getElementById('m3-assign-trip').value;
        const payload = {
            driver_id: parseInt(document.getElementById('m3-assign-driver').value),
            vehicle_id: parseInt(document.getElementById('m3-assign-vehicle').value),
            trip_id: tripVal ? parseInt(tripVal) : null,
            notes: document.getElementById('m3-assign-notes').value.trim()
        };
        try {
            const res = await API.assignments.create(payload);
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadAssignments(), Dashboard.loadAll(), Operations.loadTrips()]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    async completeAssignment(id) {
        try {
            const res = await API.assignments.complete(id);
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadAssignments(), Dashboard.loadAll()]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    // -------------------------------------------------------------
    // FUEL MONITORING & ANALYTICS
    // -------------------------------------------------------------
    async loadFuel() {
        try {
            const filters = {
                vehicle_id: document.getElementById('fuel-filter-vehicle')?.value || '',
                fuel_type: document.getElementById('fuel-filter-type')?.value || ''
            };
            const res = await API.fuel.list(filters);
            this.fuelRecords = res.records || [];
            this.renderFuelTable(res.total_liters || 0, res.total_cost || 0);
        } catch (err) {
            console.error('Failed to load fuel records:', err);
        }
    },

    renderFuelTable(totalLiters, totalCost) {
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt('fuel-total-liters', `${Number(totalLiters).toLocaleString()} L`);
        setTxt('fuel-total-cost', `$${Number(totalCost).toLocaleString(undefined, { minimumFractionDigits: 2 })}`);

        const tbody = document.getElementById('fuel-table-body');
        if (!tbody) return;
        if (!this.fuelRecords.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-slate-500">No fuel records found.</td></tr>';
            return;
        }
        tbody.innerHTML = this.fuelRecords.map(f => `
            <tr class="border-b border-slate-800/80 hover:bg-slate-800/30 text-xs">
                <td class="py-2.5 px-4 font-mono-code font-bold text-blue-400">${f.vehicle_plate}</td>
                <td class="py-2.5 px-4 text-slate-300">${f.fuel_type}</td>
                <td class="py-2.5 px-4 font-mono-code text-slate-200">${f.quantity_liters} L @ $${f.price_per_liter}/L</td>
                <td class="py-2.5 px-4 font-mono-code font-bold text-emerald-300">$${Number(f.total_cost).toFixed(2)}</td>
                <td class="py-2.5 px-4 font-mono-code text-amber-300">${f.fuel_efficiency_kmpl > 0 ? `${f.fuel_efficiency_kmpl} km/L` : '--'}</td>
                <td class="py-2.5 px-4 text-slate-400">${f.refuel_date} • ${f.station}</td>
            </tr>
        `).join('');
    },

    openFuelModal() {
        if (!Auth.canDispatch()) {
            UI.showToast('Restricted: Admin, Fleet Manager, or Dispatcher required.', 'error');
            return;
        }
        this.populateMaintenanceDropdowns();
        document.getElementById('fuel-date').value = new Date().toISOString().slice(0, 10);
        UI.openModal('fuel-modal');
    },

    async saveFuelRecord() {
        const payload = {
            vehicle_id: parseInt(document.getElementById('fuel-vehicle-select').value),
            fuel_type: document.getElementById('fuel-type-input').value,
            quantity_liters: parseFloat(document.getElementById('fuel-qty').value),
            price_per_liter: parseFloat(document.getElementById('fuel-price').value),
            distance_since_last_km: parseFloat(document.getElementById('fuel-distance').value || '0'),
            odometer_km: parseFloat(document.getElementById('fuel-odometer').value || '0'),
            refuel_date: document.getElementById('fuel-date').value,
            station: document.getElementById('fuel-station').value.trim() || 'Fleet Hub Fuel Station'
        };
        try {
            const res = await API.fuel.create(payload);
            UI.closeModal('fuel-modal');
            UI.showToast(res.message, 'success');
            await Promise.all([this.loadFuel(), this.loadAnalyticsDashboard()]);
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    // -------------------------------------------------------------
    // OPERATIONAL ANALYTICS & FLEET PERFORMANCE CHARTS
    // -------------------------------------------------------------
    async loadAnalyticsDashboard() {
        try {
            const filters = {
                vehicle_id: document.getElementById('analytics-filter-vehicle')?.value || '',
                driver_id: document.getElementById('analytics-filter-driver')?.value || '',
                trip_status: document.getElementById('analytics-filter-trip-status')?.value || '',
                start_date: document.getElementById('analytics-start-date')?.value || '',
                end_date: document.getElementById('analytics-end-date')?.value || ''
            };
            const res = await API.analytics.dashboard(filters);
            const a = res.analytics;
            this.renderAnalyticsCards(a);
            this.renderInsights(a.operational_insights || []);
            this.renderCharts(a);
        } catch (err) {
            console.error('Failed to load analytics:', err);
        }
    },

    renderAnalyticsCards(a) {
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt('an-utilisation', `${a.fleet_summary.fleet_utilisation_pct}%`);
        setTxt('an-ontime-pct', `${a.delivery_performance.on_time_pct}%`);
        setTxt('an-total-distance', `${Number(a.distance_analytics.total_distance_km).toLocaleString()} km`);
        setTxt('an-avg-fuel-eff', `${a.fuel_analytics.avg_efficiency_kmpl} km/L`);
        setTxt('an-driver-ontrip', a.driver_summary.on_trip_drivers);
        setTxt('an-driver-avail', a.driver_summary.available_drivers);
    },

    renderInsights(insights) {
        const container = document.getElementById('operational-insights-list');
        if (!container) return;
        if (!insights.length) {
            container.innerHTML = '<div class="text-xs text-slate-500">No operational anomalies detected.</div>';
            return;
        }
        container.innerHTML = insights.map(ins => `
            <div class="p-3 rounded-xl border text-xs ${
                ins.severity === 'danger' ? 'bg-rose-950/40 border-rose-700/60 text-rose-200' :
                ins.severity === 'warning' ? 'bg-amber-950/40 border-amber-700/60 text-amber-200' :
                'bg-blue-950/40 border-blue-700/60 text-blue-200'
            }">
                <div class="font-bold uppercase tracking-wider text-[10px] mb-1">${ins.category}</div>
                <div>${ins.message}</div>
            </div>
        `).join('');
    },

    renderCharts(a) {
        if (typeof Chart === 'undefined') return;

        const destroyIfExists = (key) => {
            if (this.charts[key]) {
                this.charts[key].destroy();
                delete this.charts[key];
            }
        };

        Chart.defaults.color = '#94a3b8';
        Chart.defaults.borderColor = 'rgba(148, 163, 184, 0.12)';

        // 1. Vehicle Utilisation Doughnut
        const ctxUtil = document.getElementById('chart-utilisation');
        if (ctxUtil) {
            destroyIfExists('util');
            this.charts.util = new Chart(ctxUtil, {
                type: 'doughnut',
                data: {
                    labels: ['Active / Assigned', 'Available (Idle)', 'In Maintenance'],
                    datasets: [{
                        data: [
                            a.fleet_summary.active_vehicles,
                            a.fleet_summary.available_vehicles,
                            a.fleet_summary.maintenance_vehicles
                        ],
                        backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
                        borderWidth: 0
                    }]
                },
                options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
            });
        }

        // 2. Trip Performance Bar
        const ctxTrips = document.getElementById('chart-trips');
        if (ctxTrips) {
            destroyIfExists('trips');
            this.charts.trips = new Chart(ctxTrips, {
                type: 'bar',
                data: {
                    labels: ['Completed', 'In Transit', 'Scheduled', 'Delayed', 'Cancelled'],
                    datasets: [{
                        label: 'Trips',
                        data: [
                            a.trip_performance.completed,
                            a.trip_performance.in_transit,
                            a.trip_performance.scheduled,
                            a.trip_performance.delayed,
                            a.trip_performance.cancelled
                        ],
                        backgroundColor: ['#10b981', '#3b82f6', '#a855f7', '#ef4444', '#64748b'],
                        borderRadius: 6
                    }]
                },
                options: { responsive: true, plugins: { legend: { display: false } } }
            });
        }

        // 3. Driver Performance Bar
        const ctxDrivers = document.getElementById('chart-drivers');
        if (ctxDrivers) {
            destroyIfExists('drivers');
            const topDrivers = (a.driver_performance || []).slice(0, 6);
            this.charts.drivers = new Chart(ctxDrivers, {
                type: 'bar',
                data: {
                    labels: topDrivers.map(d => d.driver_name),
                    datasets: [
                        { label: 'Completed Trips', data: topDrivers.map(d => d.completed_trips), backgroundColor: '#3b82f6' },
                        { label: 'On-Time Deliveries', data: topDrivers.map(d => d.successful_deliveries), backgroundColor: '#10b981' },
                        { label: 'Delayed', data: topDrivers.map(d => d.delayed_deliveries), backgroundColor: '#ef4444' }
                    ]
                },
                options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
            });
        }

        // 4. Fuel & Maintenance Expense by Vehicle
        const ctxFuel = document.getElementById('chart-fuel');
        if (ctxFuel) {
            destroyIfExists('fuel');
            const fv = (a.fuel_analytics.by_vehicle || []).slice(0, 6);
            this.charts.fuel = new Chart(ctxFuel, {
                type: 'bar',
                data: {
                    labels: fv.map(x => x.registration_number),
                    datasets: [
                        { label: 'Fuel Spend ($)', data: fv.map(x => x.total_cost), backgroundColor: '#f59e0b', borderRadius: 6 },
                        { label: 'Efficiency (km/L)', data: fv.map(x => x.efficiency_kmpl), backgroundColor: '#10b981', borderRadius: 6 }
                    ]
                },
                options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
            });
        }
    },

    // -------------------------------------------------------------
    // BACKGROUND JOBS SCHEDULER
    // -------------------------------------------------------------
    async loadJobs() {
        try {
            const res = await API.analytics.jobs();
            const sched = res.scheduler;
            const tbody = document.getElementById('jobs-log-body');
            if (!tbody) return;
            const logs = sched.recent_jobs || [];
            tbody.innerHTML = logs.slice(0, 8).map(j => `
                <tr class="border-b border-slate-800/70 text-xs">
                    <td class="py-2 px-3 font-mono-code text-blue-400">${j.job_name}</td>
                    <td class="py-2 px-3">
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${j.status === 'Success' ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'}">${j.status}</span>
                    </td>
                    <td class="py-2 px-3 text-slate-300">${j.details}</td>
                    <td class="py-2 px-3 font-mono-code text-slate-500">${j.executed_at}</td>
                </tr>
            `).join('');
        } catch (err) {
            console.error('Failed to load background jobs:', err);
        }
    },

    async triggerJob(jobName) {
        try {
            const res = await API.analytics.runJob(jobName);
            UI.showToast(`Job '${jobName}': ${res.result.details}`, 'success');
            await this.loadAll();
            if (window.Operations) await Operations.loadTracking();
        } catch (err) {
            UI.showToast(err.message, 'error');
        }
    },

    printMaintenanceReport() {
        window.print();
    }
};
window.AnalyticsUI = AnalyticsUI;
