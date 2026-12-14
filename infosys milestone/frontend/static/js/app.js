/**
 * FleetFlow Main Application Bootstrap & UI Utilities (Milestones 1, 2 & 3)
 */
const UI = {
    openModal(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.remove('hidden');
            el.classList.add('flex');
        }
    },

    closeModal(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }
    },

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        let bgClasses = 'bg-slate-800 text-slate-100 border-slate-700';

        if (type === 'success') {
            bgClasses = 'bg-emerald-950/90 text-emerald-200 border-emerald-700/60';
        } else if (type === 'error') {
            bgClasses = 'bg-rose-950/90 text-rose-200 border-rose-700/60';
        } else if (type === 'warning') {
            bgClasses = 'bg-amber-950/90 text-amber-200 border-amber-700/60';
        }

        toast.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border shadow-xl flex items-center gap-2 text-sm font-medium transition-all duration-300 transform translate-y-4 opacity-0 ${bgClasses}`;
        toast.innerHTML = `<span>${message}</span>`;
        document.body.appendChild(toast);

        requestAnimationFrame(() => {
            toast.classList.remove('translate-y-4', 'opacity-0');
        });

        setTimeout(() => {
            toast.classList.add('translate-y-4', 'opacity-0');
            setTimeout(() => toast.remove(), 300);
        }, 3500);
    },

    switchTab(tabName) {
        const tabs = [
            'fleet-tab',
            'drivers-tab',
            'shipments-tab',
            'tracking-tab',
            'maintenance-tab',
            'analytics-tab',
            'architecture-tab'
        ];
        tabs.forEach(t => {
            const el = document.getElementById(t);
            if (el) el.classList.add('hidden');
        });

        document.querySelectorAll('[data-tab]').forEach(btn => {
            btn.classList.remove('text-blue-400', 'border-blue-500');
            btn.classList.add('text-slate-400', 'border-transparent');
        });

        const activeEl = document.getElementById(`${tabName}-tab`);
        if (activeEl) activeEl.classList.remove('hidden');

        const activeBtn = document.querySelector(`[data-tab="${tabName}"]`);
        if (activeBtn) {
            activeBtn.classList.add('text-blue-400', 'border-blue-500');
            activeBtn.classList.remove('text-slate-400', 'border-transparent');
        }

        // Refresh specific tab views when opened
        if (tabName === 'tracking' && window.Operations) {
            Operations.ensureMap();
            Operations.loadTracking();
        } else if (tabName === 'shipments' && window.Operations) {
            Operations.loadShipments();
            Operations.loadTrips();
        } else if (tabName === 'maintenance' && window.AnalyticsUI) {
            AnalyticsUI.loadMaintenance();
            AnalyticsUI.loadAssignments();
        } else if (tabName === 'analytics' && window.AnalyticsUI) {
            AnalyticsUI.loadAnalyticsDashboard();
            AnalyticsUI.loadFuel();
            AnalyticsUI.loadJobs();
        }
    }
};

// Global click handler to close modals when clicking backdrop
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-backdrop')) {
        const modal = e.target.closest('.modal-container');
        if (modal) {
            UI.closeModal(modal.id);
        }
    }
});

// App Startup
document.addEventListener('DOMContentLoaded', () => {
    Auth.init();
    Dashboard.init();
    if (window.Operations) Operations.init();
    if (window.AnalyticsUI) AnalyticsUI.init();
});
