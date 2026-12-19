import React, { useState } from 'react';
import { X, CheckCheck, Bell, AlertTriangle, Info, CheckCircle2, AlertOctagon, Send } from 'lucide-react';
import api from '../services/api';

export default function NotificationDrawer({ isOpen, onClose, notifications, onRefresh, unreadCount }) {
  const [filter, setFilter] = useState('all');
  const [simulating, setSimulating] = useState(false);

  if (!isOpen) return null;

  const markAllRead = async () => {
    try {
      await api.post('/api/notifications/mark-all-read');
      onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  const markSingleRead = async (id) => {
    try {
      await api.put(`/api/notifications/${id}/read`);
      onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  const triggerSimulatedAlert = async () => {
    setSimulating(true);
    try {
      const sampleAlerts = [
        {
          title: "Speeding Geofence Breach: AP39FF1024",
          message: "Vehicle exceeded 80 km/h corridor threshold near Kodad checkpost.",
          category: "route",
          channel: "sms",
          severity: "warning"
        },
        {
          title: "Low Fuel Alert: TN07RT8820",
          message: "Fuel tank level dropped below 15% safety limit.",
          category: "maintenance",
          channel: "push",
          severity: "danger"
        },
        {
          title: "Delivery Milestone Reached: FF-2026-1002",
          message: "Temperature-controlled consignment passed Bengaluru Outer Ring Road.",
          category: "shipment",
          channel: "email",
          severity: "info"
        }
      ];
      const randomAlert = sampleAlerts[Math.floor(Math.random() * sampleAlerts.length)];
      await api.post('/api/notifications/simulate-alert', randomAlert);
      onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setSimulating(false);
    }
  };

  const filtered = notifications.filter(n => {
    if (filter === 'all') return true;
    if (filter === 'unread') return !n.is_read;
    return n.category === filter;
  });

  const getSeverityIcon = (sev) => {
    switch (sev) {
      case 'danger':
        return <AlertOctagon size={16} className="text-rose-600" />;
      case 'warning':
        return <AlertTriangle size={16} className="text-amber-500" />;
      case 'success':
        return <CheckCircle2 size={16} className="text-emerald-500" />;
      default:
        return <Info size={16} className="text-blue-500" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10 border-l border-slate-200 animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-blue-600" />
            <h2 className="text-base font-bold text-slate-800">Notification Center</h2>
            {unreadCount > 0 && (
              <span className="text-xs bg-rose-100 text-rose-700 font-bold px-2 py-0.5 rounded-full">
                {unreadCount} unread
              </span>
            )}
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        {/* Action bar & filters */}
        <div className="p-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex gap-1 overflow-x-auto text-xs">
            {['all', 'unread', 'maintenance', 'shipment', 'route'].map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 rounded-lg capitalize font-medium transition-colors ${
                  filter === tab
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            onClick={markAllRead}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            <CheckCheck size={14} />
            Mark all read
          </button>
        </div>

        {/* Notifications list */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400">
              <Bell size={36} className="stroke-[1.5] mb-2 text-slate-300" />
              <p className="text-sm font-medium">No notifications in this view</p>
              <p className="text-xs text-slate-400 mt-1">You're completely up to date!</p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                onClick={() => !item.is_read && markSingleRead(item.id)}
                className={`p-3 rounded-xl border transition-all cursor-pointer ${
                  item.is_read
                    ? 'bg-slate-50/60 border-slate-200/70 text-slate-600'
                    : 'bg-white border-blue-200/80 shadow-sm ring-1 ring-blue-500/10'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 p-1 rounded-lg bg-slate-100 flex-shrink-0">
                    {getSeverityIcon(item.severity)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <h4 className={`text-xs font-semibold truncate ${item.is_read ? 'text-slate-700' : 'text-slate-900'}`}>
                        {item.title}
                      </h4>
                      <span className="text-[10px] text-slate-400 font-mono flex-shrink-0 uppercase">
                        {item.channel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                      {item.message}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="capitalize font-medium text-slate-500">{item.category}</span>
                      {!item.is_read && (
                        <span className="text-blue-600 font-bold hover:underline">Mark as read</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer with Simulate Alert Trigger */}
        <div className="p-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Simulate real-time IoT alert
          </div>
          <button
            onClick={triggerSimulatedAlert}
            disabled={simulating}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
          >
            <Send size={13} />
            <span>{simulating ? 'Broadcasting...' : 'Simulate Alert'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
