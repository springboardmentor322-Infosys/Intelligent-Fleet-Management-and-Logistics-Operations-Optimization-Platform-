import React from 'react';

export default function StatCard({ title, value, subValue, trend, icon: Icon, iconColor = 'text-blue-600', iconBg = 'bg-blue-50' }) {
  return (
    <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all duration-200 flex items-start justify-between">
      <div>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{title}</p>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">{value}</span>
          {trend && (
            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-md ${
              trend.isPositive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
            }`}>
              {trend.isPositive ? '↑' : '↓'} {trend.value}
            </span>
          )}
        </div>
        {subValue && (
          <p className="mt-1.5 text-xs text-slate-500 font-medium">{subValue}</p>
        )}
      </div>

      <div className={`p-3 rounded-xl ${iconBg} ${iconColor} flex-shrink-0`}>
        <Icon size={24} className="stroke-[2.2]" />
      </div>
    </div>
  );
}
