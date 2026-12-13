import React, { useState } from 'react';
import { 
  FileSpreadsheet, 
  Download, 
  Printer, 
  FileText, 
  Filter, 
  CheckCircle2, 
  Table, 
  Fuel, 
  Truck, 
  Users, 
  Package, 
  Wrench 
} from 'lucide-react';
import api, { API_BASE_URL } from '../services/api';

const REPORT_TYPES = [
  { id: 'fleet', name: 'Fleet Utilization Report', icon: Truck, desc: 'Vehicle operational state, capacity utilization, and odometer telemetry.' },
  { id: 'fuel', name: 'Fuel Consumption Report', icon: Fuel, desc: 'Liters burned, estimated ranges, and vehicle energy efficiency benchmarks.' },
  { id: 'drivers', name: 'Driver Performance Report', icon: Users, desc: 'Safety ratings, attendance consistency, and trip distance completions.' },
  { id: 'deliveries', name: 'Delivery Performance Report', icon: Package, desc: 'On-time delivery success rate, delays, and consignment manifests.' },
  { id: 'maintenance', name: 'Maintenance & Service Report', icon: Wrench, desc: 'Category breakdown (Oil, Tires, Engine, Brakes), costs, and workshop dates.' }
];

export default function Reports() {
  const [selectedReport, setSelectedReport] = useState('fleet');
  const [exportFormat, setExportFormat] = useState('csv');
  const [previewData, setPreviewData] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchPreview = async (reportType) => {
    setLoading(true);
    try {
      const res = await api.get(`/api/reports/export?report_type=${reportType}&export_format=json`);
      setPreviewData(res.data);
    } catch (err) {
      console.error("Preview fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = (format) => {
    const token = localStorage.getItem('fleetflow_token');
    const url = `${API_BASE_URL}/api/reports/export?report_type=${selectedReport}&export_format=${format}`;
    
    if (format === 'pdf') {
      window.open(url, '_blank');
    } else {
      // Trigger download via anchor
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `FleetFlow_${selectedReport}.${format === 'excel' ? 'xlsx' : 'csv'}`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Reports &amp; Data Export</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Generate audit-compliant enterprise reports in PDF, Microsoft Excel, and CSV formats.
        </p>
      </div>

      {/* Report Types Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {REPORT_TYPES.map((rep) => {
          const Icon = rep.icon;
          const isSelected = selectedReport === rep.id;
          return (
            <div
              key={rep.id}
              onClick={() => {
                setSelectedReport(rep.id);
                fetchPreview(rep.id);
              }}
              className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                isSelected
                  ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20 shadow-sm'
                  : 'bg-white hover:bg-slate-50/80 border-slate-200/80 shadow-sm'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl ${isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  <Icon size={20} />
                </div>
                <h3 className="font-bold text-slate-900 text-sm">{rep.name}</h3>
              </div>
              <p className="text-xs text-slate-500 mt-2.5 leading-relaxed">{rep.desc}</p>
            </div>
          );
        })}
      </div>

      {/* Export Action Bar */}
      <div className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="font-bold text-slate-900 text-sm">
            Export <span className="text-blue-600 capitalize">{selectedReport}</span> Dataset
          </h3>
          <p className="text-xs text-slate-500">Ready for regulatory compliance, customer billing, and internal auditing.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => handleDownload('csv')}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold transition-all flex items-center gap-2 border border-slate-200"
          >
            <Download size={15} />
            <span>Download CSV</span>
          </button>

          <button
            onClick={() => handleDownload('excel')}
            className="px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs sm:text-sm font-bold transition-all flex items-center gap-2 border border-emerald-200"
          >
            <FileSpreadsheet size={15} />
            <span>Export Excel (.xlsx)</span>
          </button>

          <button
            onClick={() => handleDownload('pdf')}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shadow-md shadow-blue-600/30"
          >
            <Printer size={15} />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Live Data Preview */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Table size={16} className="text-blue-600" />
            <h3 className="font-bold text-slate-900 text-sm">Instant Audit Preview</h3>
          </div>
          <button
            onClick={() => fetchPreview(selectedReport)}
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            Load / Refresh Preview
          </button>
        </div>

        <div className="p-4 overflow-x-auto">
          {loading ? (
            <div className="py-12 text-center text-slate-400 text-xs font-semibold">
              Generating report dataset preview...
            </div>
          ) : !previewData || previewData.records?.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Click "Load / Refresh Preview" to inspect table records.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                  {Object.keys(previewData.records[0]).map((col) => (
                    <th key={col} className="py-2.5 px-3 whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewData.records.slice(0, 8).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {Object.values(row).map((val, cellIdx) => (
                      <td key={cellIdx} className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {String(val)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
