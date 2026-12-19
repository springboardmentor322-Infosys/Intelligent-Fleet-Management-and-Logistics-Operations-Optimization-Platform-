import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, Lock, Mail, ArrowRight, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const [email, setEmail] = useState('admin@fleetflow.com');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.detail || 'Authentication failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  const setDemoCredentials = (demoEmail, demoPassword) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col lg:flex-row text-slate-100">
      {/* Left Brand Panel */}
      <div className="lg:w-1/2 p-8 lg:p-16 flex flex-col justify-between bg-gradient-to-br from-blue-950 via-slate-900 to-slate-950 border-r border-slate-800 relative overflow-hidden">
        {/* Glow backdrop effect */}
        <div className="absolute top-1/4 -left-20 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-10 right-10 w-80 h-80 bg-indigo-600/15 rounded-full blur-3xl pointer-events-none" />

        {/* Top Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30">
            <Truck size={26} />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-white">
              Fleet<span className="text-blue-500">Flow</span>
            </h1>
            <p className="text-xs text-slate-400 font-medium">Enterprise Logistics &amp; Telematics OS</p>
          </div>
        </div>

        {/* Center Pitch */}
        <div className="relative z-10 my-12 lg:my-0 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold mb-6">
            <ShieldCheck size={14} />
            <span>Next-Gen Intelligent Fleet Management</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Centralized Visibility. Real-Time Telematics.
          </h2>
          <p className="mt-4 text-slate-400 text-sm sm:text-base leading-relaxed">
            Monitor commercial fleets, automate route optimization, prevent vehicle breakdowns, and track critical shipments in real time from a single high-performance command center.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="text-blue-400 font-bold text-lg">99.8%</div>
              <div className="text-slate-400 mt-0.5">Real-time GPS Tracking Accuracy</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="text-emerald-400 font-bold text-lg">-18.4%</div>
              <div className="text-slate-400 mt-0.5">Fuel &amp; Operating Cost Reduction</div>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="relative z-10 text-xs text-slate-500">
          &copy; 2026 FleetFlow Technologies. Built for Enterprise Supply Chains.
        </div>
      </div>

      {/* Right Login Card Panel */}
      <div className="lg:w-1/2 p-6 sm:p-12 lg:p-16 flex items-center justify-center bg-slate-950">
        <div className="w-full max-w-md">
          <div className="bg-slate-900/90 border border-slate-800 p-8 sm:p-10 rounded-3xl shadow-2xl backdrop-blur-xl">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-white tracking-tight">Sign In to FleetFlow</h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">Enter your credentials to access operations command.</p>
            </div>

            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5">
                <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Work Email</label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@fleetflow.com"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700/80 focus:border-blue-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700/80 focus:border-blue-500 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                <span>{loading ? 'Authenticating...' : 'Sign In to Workspace'}</span>
                <ArrowRight size={16} />
              </button>
            </form>

            {/* Quick Demo Role Logins */}
            <div className="mt-8 pt-6 border-t border-slate-800">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">
                Quick Demo Role Switcher
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setDemoCredentials('admin@fleetflow.com', 'admin123')}
                  className="p-2 text-left rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                >
                  <div className="font-semibold text-blue-400">Administrator</div>
                  <div className="text-[10px] text-slate-400">Full System Control</div>
                </button>
                <button
                  type="button"
                  onClick={() => setDemoCredentials('manager@fleetflow.com', 'manager123')}
                  className="p-2 text-left rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                >
                  <div className="font-semibold text-emerald-400">Fleet Manager</div>
                  <div className="text-[10px] text-slate-400">Vehicles &amp; Routes</div>
                </button>
                <button
                  type="button"
                  onClick={() => setDemoCredentials('dispatcher@fleetflow.com', 'dispatcher123')}
                  className="p-2 text-left rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                >
                  <div className="font-semibold text-amber-400">Dispatcher</div>
                  <div className="text-[10px] text-slate-400">Shipments &amp; Trips</div>
                </button>
                <button
                  type="button"
                  onClick={() => setDemoCredentials('driver@fleetflow.com', 'driver123')}
                  className="p-2 text-left rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                >
                  <div className="font-semibold text-purple-400">Driver</div>
                  <div className="text-[10px] text-slate-400">Trip &amp; Telematics</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
