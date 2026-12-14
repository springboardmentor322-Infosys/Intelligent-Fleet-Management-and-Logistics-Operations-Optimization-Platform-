/**
 * FleetFlow Dashboard Engine
 * Handles statistics cards, dynamic vehicle table rendering, filtering, and driver assignment.
 */
const Dashboard = {
    vehicles: [],
    drivers: [],
    activeFilters: {
        status: 'all',
        type: 'all',
        search: ''
    },

    init() {
        this.bindEvents();
        if (API.getToken()) {
            this.loadAll();
        } else {
            // If no token, prompt login
            UI.openModal('auth-modal');
        }
    },

    bindEvents() {
        // Status filter buttons
        document.querySelectorAll('[data-filter-status]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-filter-status]').forEach(b => {
                    b.classList.remove('bg-blue-600', 'text-white');
                    b.classList.add('bg-slate-800', 'text-slate-300');
                });
                btn.classList.add('bg-blue-600', 'text-white');
                btn.classList.remove('bg-slate-800', 'text-slate-300');
                this.activeFilters.status = btn.getAttribute('data-filter-status');
                this.loadVehicles();
            });
        });

        // Vehicle type dropdown
        const typeSelect = document.getElementById('filter-vehicle-type');
        if (typeSelect) {
            typeSelect.addEventListener('change', (e) => {
                this.activeFilters.type = e.target.value;
                this.loadVehicles();
            });
        }

        // Search input with debounce
        const searchInput = document.getElementById('search-input');
        if (searchInput) {
            let debounceTimer;
            searchInput.addEventListener('input', (e) => {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    this.activeFilters.search = e.target.value.trim();
                    this.loadVehicles();
                }, 250);
            });
        }

        // Refresh button
        const refreshBtn = document.getElementById('btn-refresh');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                this.loadAll();
                UI.showToast('Fleet data refreshed', 'info');
            });
        }

        // Save new vehicle button in modal
        const vehicleForm = document.getElementById('vehicle-modal-form');
        if (vehicleForm) {
            vehicleForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.saveVehicle();
            });
        }

        // Save driver assignment in modal
        const assignForm = document.getElementById('assign-driver-form');
        if (assignForm) {
            assignForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.submitDriverAssignment();
            });
        }
    },

    async loadAll() {
        await Promise.all([
            this.loadStats(),
            this.loadVehicles(),
            this.loadDrivers()
        ]);
        if (window.AnalyticsUI) {
            AnalyticsUI.populateMaintenanceDropdowns();
            AnalyticsUI.populateAssignmentDropdowns();
        }
    },

    async loadStats() {
        try {
            const res = await API.stats.getOverview();
            const ov = res.overview;
            document.getElementById('stat-total-fleet').textContent = ov.total_fleet_count;
            document.getElementById('stat-active').textContent = ov.active_vehicles;
            document.getElementById('stat-maintenance').textContent = ov.maintenance_vehicles;
            document.getElementById('stat-idle').textContent = ov.idle_vehicles;
            document.getElementById('stat-unassigned-drivers').textContent = ov.unassigned_drivers;
            document.getElementById('stat-total-drivers').textContent = ov.total_drivers;
        } catch (err) {
            console.error('Failed to load stats:', err);
        }
    },

    async loadDrivers() {
        try {
            const res = await API.drivers.list();
            this.drivers = res.drivers || [];
            this.populateDriverDropdowns();
            this.renderDriversList();
        } catch (err) {
            console.error('Failed to load drivers:', err);
        }
    },

    populateDriverDropdowns() {
        const selects = [
            document.getElementById('vehicle-driver-select'),
            document.getElementById('modal-assign-driver-select')
        ];

        selects.forEach(select => {
            if (!select) return;
            const currentVal = select.value;
            select.innerHTML = '<option value="">-- No Driver Assigned (Idle) --</option>';
            this.drivers.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.textContent = `${d.full_name} (${d.license_number}) [${d.status}]`;
                select.appendChild(opt);
            });
            if (currentVal) select.value = currentVal;
        });
    },

    async loadVehicles() {
        const tableBody = document.getElementById('vehicles-table-body');
        const emptyState = document.getElementById('vehicles-empty-state');
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="py-12 text-center text-slate-400">
                    <svg class="animate-spin h-6 w-6 mx-auto mb-2 text-blue-500" fill="none" viewBox="0 0 24 24">
                        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                    </svg>
                    Fetching live fleet records...
                </td>
            </tr>
        `;

        try {
            const res = await API.vehicles.list(this.activeFilters);
            this.vehicles = res.vehicles || [];

            if (this.vehicles.length === 0) {
                tableBody.innerHTML = '';
                emptyState.classList.remove('hidden');
            } else {
                emptyState.classList.add('hidden');
                this.renderVehiclesTable();
            }
        } catch (err) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="py-8 text-center text-rose-400">
                        Error loading vehicles: ${err.message}
                    </td>
                </tr>
            `;
        }
    },

    renderVehiclesTable() {
        const tableBody = document.getElementById('vehicles-table-body');
        tableBody.innerHTML = '';
        const canWrite = Auth.canWriteVehicles();

        this.vehicles.forEach(v => {
            const tr = document.createElement('tr');
            tr.className = 'border-b border-slate-800/80 hover:bg-slate-800/30 transition-colors';

            // Status Badge logic
            let statusBadge = '';
            if (v.operational_status === 'Active') {
                statusBadge = `
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold badge-active">
                        <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 pulse-active"></span>
                        Active
                    </span>
                `;
            } else if (v.operational_status === 'In Maintenance') {
                statusBadge = `
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold badge-maintenance">
                        <span class="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
                        In Maintenance
                    </span>
                `;
            } else {
                statusBadge = `
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold badge-idle">
                        <span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                        Idle
                    </span>
                `;
            }

            // Driver assignment badge
            let driverCell = '';
            if (v.assigned_driver_name) {
                driverCell = `
                    <div class="flex items-center gap-2">
                        <div class="w-7 h-7 rounded-full bg-blue-600/20 text-blue-400 flex items-center justify-center text-xs font-bold border border-blue-500/30">
                            ${v.assigned_driver_name.charAt(0)}
                        </div>
                        <div>
                            <div class="text-sm font-medium text-slate-200">${v.assigned_driver_name}</div>
                            <div class="text-xs text-slate-400 font-mono-code">${v.assigned_driver_phone || 'Assigned'}</div>
                        </div>
                    </div>
                `;
            } else {
                driverCell = `
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-slate-400 bg-slate-800 border border-slate-700/60">
                        Unassigned
                    </span>
                `;
            }

            // Actions logic based on RBAC
            let actionsCell = '';
            if (canWrite) {
                actionsCell = `
                    <div class="flex items-center gap-2">
                        <button onclick="Dashboard.openEditVehicleModal(${v.id})" 
                                class="px-2.5 py-1 text-xs font-medium rounded bg-slate-700 hover:bg-slate-600 text-slate-200 transition"
                                title="Edit Vehicle Specifications">
                            Edit
                        </button>
                        <button onclick="Dashboard.openAssignModal(${v.id})" 
                                class="px-2.5 py-1 text-xs font-medium rounded bg-blue-600/30 hover:bg-blue-600/50 text-blue-300 border border-blue-500/40 transition"
                                title="Assign / Reassign Driver">
                            Assign
                        </button>
                        <button onclick="Dashboard.deleteVehicle(${v.id}, '${v.registration_number}')" 
                                class="px-2.5 py-1 text-xs font-medium rounded bg-rose-900/30 hover:bg-rose-900/50 text-rose-300 border border-rose-700/40 transition"
                                title="Delete Vehicle">
                            Delete
                        </button>
                    </div>
                `;
            } else {
                actionsCell = `
                    <span class="text-xs text-slate-500 italic flex items-center gap-1">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                        Read-Only
                    </span>
                `;
            }

            // Format capacity
            const capKg = Number(v.load_capacity_kg).toLocaleString();
            const capTons = (Number(v.load_capacity_kg) / 1000).toFixed(1);

            tr.innerHTML = `
                <td class="py-3.5 px-4">
                    <div class="font-mono-code font-bold text-slate-100 flex items-center gap-2">
                        <span class="px-2 py-0.5 rounded bg-slate-800 text-blue-400 border border-slate-700 text-xs">
                            ${v.registration_number}
                        </span>
                    </div>
                    ${v.notes ? `<div class="text-xs text-slate-400 mt-1 truncate max-w-[200px]">${v.notes}</div>` : ''}
                </td>
                <td class="py-3.5 px-4 text-sm text-slate-300">
                    ${v.vehicle_type}
                </td>
                <td class="py-3.5 px-4 text-sm text-slate-300">
                    <span class="font-medium text-slate-200">${capKg} kg</span>
                    <span class="text-xs text-slate-500 block">(${capTons} t)</span>
                </td>
                <td class="py-3.5 px-4 text-sm">
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium 
                        ${v.fuel_type === 'Electric' ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60' : 'bg-slate-800 text-slate-300 border border-slate-700'}">
                        ${v.fuel_type === 'Electric' ? '⚡ ' : '⛽ '}${v.fuel_type}
                    </span>
                </td>
                <td class="py-3.5 px-4">
                    ${driverCell}
                </td>
                <td class="py-3.5 px-4">
                    ${statusBadge}
                </td>
                <td class="py-3.5 px-4">
                    ${actionsCell}
                </td>
            `;

            tableBody.appendChild(tr);
        });
    },

    openAddVehicleModal() {
        if (!Auth.canWriteVehicles()) {
            UI.showToast('Restricted: Administrator or Fleet Manager role required.', 'error');
            return;
        }
        document.getElementById('vehicle-modal-title').textContent = 'Register New Fleet Asset';
        document.getElementById('vehicle-id-input').value = '';
        document.getElementById('vehicle-plate').value = '';
        document.getElementById('vehicle-type').value = 'Heavy Truck';
        document.getElementById('vehicle-capacity').value = '20000';
        document.getElementById('vehicle-fuel').value = 'Diesel';
        document.getElementById('vehicle-status').value = 'Idle';
        document.getElementById('vehicle-notes').value = '';
        document.getElementById('vehicle-driver-select').value = '';
        document.getElementById('vehicle-modal-error').classList.add('hidden');
        UI.openModal('vehicle-modal');
    },

    openEditVehicleModal(id) {
        if (!Auth.canWriteVehicles()) return;
        const v = this.vehicles.find(item => item.id === id);
        if (!v) return;

        document.getElementById('vehicle-modal-title').textContent = `Edit Vehicle [${v.registration_number}]`;
        document.getElementById('vehicle-id-input').value = v.id;
        document.getElementById('vehicle-plate').value = v.registration_number;
        document.getElementById('vehicle-type').value = v.vehicle_type;
        document.getElementById('vehicle-capacity').value = v.load_capacity_kg;
        document.getElementById('vehicle-fuel').value = v.fuel_type;
        document.getElementById('vehicle-status').value = v.operational_status;
        document.getElementById('vehicle-notes').value = v.notes || '';
        document.getElementById('vehicle-driver-select').value = v.assigned_driver_id || '';
        document.getElementById('vehicle-modal-error').classList.add('hidden');
        UI.openModal('vehicle-modal');
    },

    async saveVehicle() {
        const id = document.getElementById('vehicle-id-input').value;
        const errBox = document.getElementById('vehicle-modal-error');
        errBox.classList.add('hidden');

        const payload = {
            registration_number: document.getElementById('vehicle-plate').value.trim(),
            vehicle_type: document.getElementById('vehicle-type').value,
            load_capacity_kg: parseFloat(document.getElementById('vehicle-capacity').value),
            fuel_type: document.getElementById('vehicle-fuel').value,
            operational_status: document.getElementById('vehicle-status').value,
            notes: document.getElementById('vehicle-notes').value.trim(),
            assigned_driver_id: document.getElementById('vehicle-driver-select').value ? 
                parseInt(document.getElementById('vehicle-driver-select').value) : null
        };

        try {
            if (id) {
                await API.vehicles.update(id, payload);
                UI.showToast(`Vehicle ${payload.registration_number} updated`, 'success');
            } else {
                await API.vehicles.create(payload);
                UI.showToast(`Vehicle ${payload.registration_number} registered into fleet`, 'success');
            }
            UI.closeModal('vehicle-modal');
            await this.loadAll();
        } catch (err) {
            errBox.textContent = err.message || 'Operation failed';
            errBox.classList.remove('hidden');
        }
    },

    openAssignModal(vehicleId) {
        if (!Auth.canWriteVehicles()) return;
        const v = this.vehicles.find(item => item.id === vehicleId);
        if (!v) return;

        document.getElementById('modal-assign-vehicle-id').value = v.id;
        document.getElementById('modal-assign-plate').textContent = v.registration_number;
        document.getElementById('modal-assign-driver-select').value = v.assigned_driver_id || '';
        UI.openModal('assign-driver-modal');
    },

    async submitDriverAssignment() {
        const vehicleId = document.getElementById('modal-assign-vehicle-id').value;
        const driverId = document.getElementById('modal-assign-driver-select').value ? 
            parseInt(document.getElementById('modal-assign-driver-select').value) : null;

        try {
            await API.vehicles.assignDriver(vehicleId, driverId);
            UI.showToast('Driver assignment updated', 'success');
            UI.closeModal('assign-driver-modal');
            await this.loadAll();
        } catch (err) {
            UI.showToast(err.message || 'Failed to assign driver', 'error');
        }
    },

    async deleteVehicle(id, regPlate) {
        if (!Auth.canWriteVehicles()) return;
        if (!confirm(`Are you sure you want to remove vehicle '${regPlate}' from the fleet catalog?`)) {
            return;
        }

        try {
            await API.vehicles.delete(id);
            UI.showToast(`Vehicle ${regPlate} removed from fleet`, 'info');
            await this.loadAll();
        } catch (err) {
            UI.showToast(err.message || 'Failed to delete vehicle', 'error');
        }
    },

    renderDriversList() {
        const listContainer = document.getElementById('drivers-list-container');
        if (!listContainer) return;
        listContainer.innerHTML = '';

        this.drivers.forEach(d => {
            const card = document.createElement('div');
            card.className = 'glass-card p-4 rounded-xl flex items-center justify-between';
            card.innerHTML = `
                <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center font-bold text-slate-300 border border-slate-700">
                        ${d.full_name.charAt(0)}
                    </div>
                    <div>
                        <div class="font-semibold text-slate-200">${d.full_name}</div>
                        <div class="text-xs text-slate-400 font-mono-code">${d.license_number} • ${d.license_type}</div>
                        <div class="text-xs text-slate-400">${d.phone} • ${d.email}</div>
                    </div>
                </div>
                <div class="text-right">
                    <span class="inline-block px-2.5 py-0.5 rounded text-xs font-medium 
                        ${d.status === 'On Duty' ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 
                          d.status === 'Available' ? 'bg-blue-950 text-blue-300 border border-blue-800' : 'bg-slate-800 text-slate-400'}">
                        ${d.status}
                    </span>
                    <div class="text-xs text-slate-400 mt-1">
                        ${d.assigned_vehicle_plate ? `Assigned to: <strong class="text-blue-400 font-mono-code">${d.assigned_vehicle_plate}</strong>` : '<span class="italic text-slate-500">No Vehicle Assigned</span>'}
                    </div>
                </div>
            `;
            listContainer.appendChild(card);
        });
    }
};
