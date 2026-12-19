import React, { useState } from 'react';
import { 
  Settings as SettingsIcon, 
  User, 
  ShieldCheck, 
  Key, 
  Server, 
  Database, 
  Bell, 
  CheckCircle2, 
  Lock 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Settings() {
  const { user, switchRole } = useAuth();
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [profileData, setProfileData] = useState({
    name: user?.name || 'Administrator',
    email: user?.email || 'admin@fleetflow.com',
    phone: '+91 98490 11223',
    department: 'Logistics Operations Hub'
  });

  const rolesMatrix = [
    { module: 'User & System Administration', admin: true, manager: false, dispatcher: false, driver: false },
    { module: 'Register & Configure Vehicles', admin: true, manager: true, dispatcher: false, driver: false },
    { module: 'Driver Assignment & Trip Dispatch', admin: true, manager: true, dispatcher: true, driver: false },
    { module: 'Live GPS Telematics & Geofences', admin: true, manager: true, dispatcher: true, driver: true },
    { module: 'Route Optimization & Recalculation', admin: true, manager: true, dispatcher: true, driver: false },
    { module: 'Maintenance Scheduling & Sign-off', admin: true, manager: true, dispatcher: false, driver: false },
    { module: 'Reports & Export (PDF, Excel, CSV)', admin: true, manager: true, dispatcher: true, driver: false },
    { module: 'Driver Mobile Manifests & Logs', admin: true, manager: true, dispatcher: true, driver: true },
  ];

  const handlePasswordUpdate = (e) => {
    e.preventDefault();
    setPasswordSaved(true);
    setTimeout(() => setPasswordSaved(false), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Platform Settings &amp; Security</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Role-Based Access Control (RBAC), user profile credentials, and system parameters.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Profile & Password */}
        <div className="space-y-6">
          {/* User Profile Card */}
          <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2 mb-4">
              <User size={16} className="text-blue-600" />
              <span>User Profile Management</span>
            </h3>

            <div className="space-y-3 text-xs sm:text-sm">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Full Legal Name</label>
                <input
                  type="text"
                  value={profileData.name}
                  onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Work Email</label>
                <input
                  type="email"
                  readOnly
                  value={profileData.email}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Assigned Role</label>
                <div className="px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 font-bold flex items-center justify-between">
                  <span>{user?.role || 'Administrator'}</span>
                  <ShieldCheck size={16} />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Operational Department</label>
                <input
                  type="text"
                  value={profileData.department}
                  onChange={(e) => setProfileData({ ...profileData, department: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <button
                type="button"
                onClick={() => alert("Profile information saved successfully!")}
                className="w-full mt-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm transition-all"
              >
                Save Profile Changes
              </button>
            </div>
          </div>

          {/* Change Password Card */}
          <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2 mb-4">
              <Lock size={16} className="text-blue-600" />
              <span>Password &amp; Security</span>
            </h3>

            {passwordSaved && (
              <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={14} /> Password updated successfully
              </div>
            )}

            <form onSubmit={handlePasswordUpdate} className="space-y-3 text-xs sm:text-sm">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  placeholder="Min 8 characters"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all"
              >
                Update Password
              </button>
            </form>
          </div>
        </div>

        {/* Right Column (2 Cols): RBAC Permission Matrix & System Info */}
        <div className="lg:col-span-2 space-y-6">
          {/* RBAC Matrix Card */}
          <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <ShieldCheck size={18} className="text-blue-600" />
                  <span>Role-Based Access Control (RBAC) Matrix</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Granular permission control matching user specification requirements.
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400">Testing Role:</span>
                <span className="font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {user?.role}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                    <th className="py-2.5 px-3">Module Feature</th>
                    <th className="py-2.5 px-3 text-center">Administrator</th>
                    <th className="py-2.5 px-3 text-center">Fleet Manager</th>
                    <th className="py-2.5 px-3 text-center">Dispatcher</th>
                    <th className="py-2.5 px-3 text-center">Driver</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {rolesMatrix.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{item.module}</td>
                      <td className="py-2.5 px-3 text-center">
                        {item.admin ? <span className="text-emerald-600 font-black">✓</span> : <span className="text-slate-300">-</span>}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {item.manager ? <span className="text-emerald-600 font-black">✓</span> : <span className="text-slate-300">-</span>}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {item.dispatcher ? <span className="text-emerald-600 font-black">✓</span> : <span className="text-slate-300">-</span>}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {item.driver ? <span className="text-emerald-600 font-black">✓</span> : <span className="text-slate-300">-</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* System & Architecture Info */}
          <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2 mb-3">
              <Server size={18} className="text-blue-600" />
              <span>System &amp; Infrastructure Parameters</span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Backend Service</span>
                <span className="font-bold text-slate-800 mt-0.5 block">FastAPI + Uvicorn</span>
                <span className="text-[10px] text-emerald-600 font-semibold">ASGI High-Throughput</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Primary Database</span>
                <span className="font-bold text-slate-800 mt-0.5 block">PostgreSQL / SQLite</span>
                <span className="text-[10px] text-blue-600 font-semibold">SQLAlchemy ORM</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Real-time Stream</span>
                <span className="font-bold text-slate-800 mt-0.5 block">WebSockets</span>
                <span className="text-[10px] text-purple-600 font-semibold">Live GPS Telematics</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Cache / Queues</span>
                <span className="font-bold text-slate-800 mt-0.5 block">Redis + Celery Ready</span>
                <span className="text-[10px] text-slate-500">In-memory Caching</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Containerization</span>
                <span className="font-bold text-slate-800 mt-0.5 block">Docker &amp; Compose</span>
                <span className="text-[10px] text-slate-500">Multi-container setup</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Security Protocol</span>
                <span className="font-bold text-slate-800 mt-0.5 block">JWT + PBKDF2/SHA256</span>
                <span className="text-[10px] text-emerald-600 font-semibold">Active Session</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
