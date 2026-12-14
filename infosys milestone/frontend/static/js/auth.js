/**
 * FleetFlow Authentication & RBAC Frontend Handler
 */
const Auth = {
    currentUser: null,

    init() {
        this.currentUser = API.getCurrentUser();
        this.bindEvents();
        this.updateUI();

        // Listen for session expiry
        window.addEventListener('auth:expired', () => {
            this.currentUser = null;
            this.updateUI();
            UI.showToast('Session expired. Please log in again.', 'warning');
        });
    },

    bindEvents() {
        // Login Form submission
        const loginForm = document.getElementById('login-form');
        if (loginForm) {
            loginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const identifier = document.getElementById('login-email').value.trim();
                const password = document.getElementById('login-password').value;
                const errBox = document.getElementById('login-error');
                errBox.classList.add('hidden');

                try {
                    const res = await API.auth.login(identifier, password);
                    API.setSession(res.token, res.user);
                    this.currentUser = res.user;
                    UI.closeModal('auth-modal');
                    this.updateUI();
                    UI.showToast(`Welcome back, ${res.user.full_name}!`, 'success');
                    Dashboard.loadAll();
                    if (window.Operations) { Operations.loadAll(); Operations.connectRealtime(); }
                    if (window.AnalyticsUI) AnalyticsUI.loadAll();
                } catch (err) {
                    errBox.textContent = err.message || 'Login failed';
                    errBox.classList.remove('hidden');
                }
            });
        }

        // Registration Form submission
        const registerForm = document.getElementById('register-form');
        if (registerForm) {
            registerForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const username = document.getElementById('reg-username').value.trim();
                const email = document.getElementById('reg-email').value.trim();
                const password = document.getElementById('reg-password').value;
                const full_name = document.getElementById('reg-fullname').value.trim();
                const role = document.getElementById('reg-role').value;
                const errBox = document.getElementById('reg-error');
                errBox.classList.add('hidden');

                try {
                    const res = await API.auth.register(username, email, password, full_name, role);
                    API.setSession(res.token, res.user);
                    this.currentUser = res.user;
                    UI.closeModal('auth-modal');
                    this.updateUI();
                    UI.showToast(`Account registered as ${res.user.role}!`, 'success');
                    Dashboard.loadAll();
                    if (window.Operations) { Operations.loadAll(); Operations.connectRealtime(); }
                    if (window.AnalyticsUI) AnalyticsUI.loadAll();
                } catch (err) {
                    errBox.textContent = err.message || 'Registration failed';
                    errBox.classList.remove('hidden');
                }
            });
        }

        // Logout button
        const logoutBtn = document.getElementById('btn-logout');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                API.clearSession();
                this.currentUser = null;
                this.updateUI();
                UI.showToast('You have been logged out.', 'info');
                UI.openModal('auth-modal');
            });
        }

        // Quick Role Login Buttons
        document.querySelectorAll('[data-quick-role]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const role = btn.getAttribute('data-quick-role');
                try {
                    const res = await API.auth.quickLogin(role);
                    API.setSession(res.token, res.user);
                    this.currentUser = res.user;
                    UI.closeModal('auth-modal');
                    this.updateUI();
                    UI.showToast(`Active role: ${role}`, 'success');
                    Dashboard.loadAll();
                    if (window.Operations) { Operations.loadAll(); Operations.connectRealtime(); }
                    if (window.AnalyticsUI) AnalyticsUI.loadAll();
                } catch (err) {
                    UI.showToast(err.message || 'Quick login failed', 'error');
                }
            });
        });
    },

    canWriteVehicles() {
        if (!this.currentUser) return false;
        const role = this.currentUser.role;
        return role === 'Administrator' || role === 'Fleet Manager';
    },

    canDispatch() {
        if (!this.currentUser) return false;
        const role = this.currentUser.role;
        return role === 'Administrator' || role === 'Fleet Manager' || role === 'Dispatcher';
    },

    updateUI() {
        const authUserBlock = document.getElementById('user-profile-block');
        const loginTriggerBtn = document.getElementById('btn-open-login');
        const addVehicleBtn = document.getElementById('btn-add-vehicle');
        const rbacNoticeBanner = document.getElementById('rbac-notice-banner');

        if (this.currentUser) {
            if (authUserBlock) authUserBlock.classList.remove('hidden');
            if (loginTriggerBtn) loginTriggerBtn.classList.add('hidden');

            document.getElementById('user-name-display').textContent = this.currentUser.full_name;
            const badge = document.getElementById('user-role-badge');
            badge.textContent = this.currentUser.role;

            // Colorize role badge
            badge.className = 'text-xs font-semibold px-2.5 py-0.5 rounded-full';
            if (this.currentUser.role === 'Administrator') {
                badge.classList.add('bg-purple-900/60', 'text-purple-300', 'border', 'border-purple-600/40');
            } else if (this.currentUser.role === 'Fleet Manager') {
                badge.classList.add('bg-blue-900/60', 'text-blue-300', 'border', 'border-blue-600/40');
            } else if (this.currentUser.role === 'Dispatcher') {
                badge.classList.add('bg-amber-900/60', 'text-amber-300', 'border', 'border-amber-600/40');
            } else {
                badge.classList.add('bg-emerald-900/60', 'text-emerald-300', 'border', 'border-emerald-600/40');
            }

            // RBAC controls on "Register Vehicle" button & notice banner
            if (this.canWriteVehicles()) {
                if (addVehicleBtn) {
                    addVehicleBtn.classList.remove('opacity-50', 'cursor-not-allowed');
                    addVehicleBtn.removeAttribute('disabled');
                    addVehicleBtn.title = "Register new fleet vehicle";
                }
                if (rbacNoticeBanner) rbacNoticeBanner.classList.add('hidden');
            } else {
                if (addVehicleBtn) {
                    addVehicleBtn.classList.add('opacity-50', 'cursor-not-allowed');
                    addVehicleBtn.setAttribute('disabled', 'disabled');
                    addVehicleBtn.title = `Restricted: ${this.currentUser.role} role has read-only access`;
                }
                if (rbacNoticeBanner) {
                    rbacNoticeBanner.classList.remove('hidden');
                    document.getElementById('rbac-notice-text').textContent =
                        `You are currently viewing FleetFlow as '${this.currentUser.role}' (Read-Only Mode). Modifying vehicles, assignments, and deleting fleet assets is restricted to Administrators and Fleet Managers.`;
                }
            }
        } else {
            if (authUserBlock) authUserBlock.classList.add('hidden');
            if (loginTriggerBtn) loginTriggerBtn.classList.remove('hidden');
            if (addVehicleBtn) addVehicleBtn.classList.add('opacity-50', 'cursor-not-allowed');
            if (rbacNoticeBanner) rbacNoticeBanner.classList.add('hidden');
        }
    }
};
