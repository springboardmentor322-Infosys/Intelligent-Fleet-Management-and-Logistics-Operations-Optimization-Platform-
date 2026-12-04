import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Fuel, RefreshCcw } from "lucide-react";
import api from "./api";
import "./FleetRecordSections.css";

function authHeaders() {
  const token = localStorage.getItem("fleetflow_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function requestMessage(error, fallback) {
  if (error.response?.status === 401) return "Your session expired. Sign in again.";
  if (!error.response) return "Cannot reach the FleetFlow API. Check that the backend is running.";
  return typeof error.response.data?.detail === "string"
    ? error.response.data.detail
    : fallback;
}

function localDateTimeInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function FuelSection({ vehicles }) {
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({
    vehicle_id: "",
    refueled_at: localDateTimeInput(),
    quantity: "",
    unit_price: "",
    odometer_km: "",
    notes: "",
  });

  const loadLogs = useCallback(async (vehicleId = "") => {
    setLoading(true);
    setError("");
    const params = vehicleId ? { vehicle_id: Number(vehicleId) } : {};
    try {
      const [logResponse, summaryResponse] = await Promise.all([
        api.get("/fuel", { headers: authHeaders(), params }),
        api.get("/fuel/summary", { headers: authHeaders(), params }),
      ]);
      setLogs(Array.isArray(logResponse.data) ? logResponse.data : []);
      setSummary(summaryResponse.data);
    } catch (requestError) {
      setError(requestMessage(requestError, "Fuel records could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadLogs(""), 0);
    return () => window.clearTimeout(timer);
  }, [loadLogs]);

  const visibleLogs = useMemo(
    () => vehicleFilter
      ? logs.filter((log) => log.vehicle_id === Number(vehicleFilter))
      : logs,
    [logs, vehicleFilter]
  );

  const submitLog = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const payload = {
      vehicle_id: Number(form.vehicle_id),
      refueled_at: new Date(form.refueled_at).toISOString(),
      quantity: form.quantity,
      quantity_unit: "LITERS",
      unit_price: form.unit_price,
      odometer_km: form.odometer_km === "" ? null : form.odometer_km,
      notes: form.notes.trim() || null,
    };
    try {
      await api.post("/fuel", payload, { headers: authHeaders() });
      setForm((current) => ({
        ...current,
        vehicle_id: "",
        quantity: "",
        unit_price: "",
        odometer_km: "",
        notes: "",
        refueled_at: localDateTimeInput(),
      }));
      setNotice("Fuel record saved.");
      await loadLogs(vehicleFilter);
    } catch (requestError) {
      setError(requestMessage(requestError, "Fuel record could not be saved."));
    } finally {
      setSubmitting(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      ["Vehicle", "Refueled at", "Quantity (liters)", "Unit price", "Total cost", "Odometer (km)", "Notes"],
      ...visibleLogs.map((log) => [
        vehicles.find((vehicle) => vehicle.id === log.vehicle_id)?.registration_number ?? `Vehicle #${log.vehicle_id}`,
        log.refueled_at,
        log.quantity,
        log.unit_price,
        log.total_cost,
        log.odometer_km,
        log.notes,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fleetflow-fuel-records.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="fleet-record-page" aria-labelledby="fuel-title">
      <header className="fleet-record-header">
        <div>
          <p className="fleet-record-eyebrow">FLEET COSTS</p>
          <h1 id="fuel-title">Fuel records</h1>
          <p>Capture actual refueling quantities, prices, and odometer readings.</p>
        </div>
        <button className="fleet-record-secondary" onClick={() => loadLogs()} disabled={loading}>
          <RefreshCcw size={16} /> Refresh
        </button>
      </header>

      {error && <p className="fleet-record-message fleet-record-error" role="alert">{error}</p>}
      {notice && <p className="fleet-record-message fleet-record-success" role="status">{notice}</p>}

      <section className="fleet-record-alerts fuel-summary-cards" aria-label="Fuel totals">
        <article><span>Recorded quantity</span><strong>{summary ? `${Number(summary.quantity_liters).toLocaleString()} L` : "—"}</strong></article>
        <article><span>Recorded total cost</span><strong>{summary ? Number(summary.total_cost).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</strong></article>
        <article><span>Refueling records</span><strong>{summary?.log_count ?? "—"}</strong></article>
      </section>
      {summary && !summary.consumption_available && (
        <p className="fleet-record-message" role="note">
          Fuel consumption is not calculated: {summary.consumption_unavailable_reason}
        </p>
      )}

      <article className="fleet-record-panel">
        <div className="fleet-record-panel-heading">
          <div><h2><Fuel size={18} /> Add a fuel log</h2><p>Recorded cost is calculated from quantity multiplied by unit price.</p></div>
        </div>
        {vehicles.length === 0 ? (
          <p className="fleet-record-empty">Add a vehicle before creating a fuel record.</p>
        ) : (
          <form className="fleet-record-form" onSubmit={submitLog}>
            <label><span>Vehicle</span><select required value={form.vehicle_id} onChange={(event) => setForm((current) => ({ ...current, vehicle_id: event.target.value }))}><option value="">Select vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration_number} · {vehicle.vehicle_type}</option>)}</select></label>
            <label><span>Refueled at</span><input required type="datetime-local" value={form.refueled_at} onChange={(event) => setForm((current) => ({ ...current, refueled_at: event.target.value }))} /></label>
            <label><span>Quantity (liters)</span><input required type="number" min="0.001" step="0.001" value={form.quantity} onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))} /></label>
            <label><span>Unit price</span><input required type="number" min="0" step="0.0001" value={form.unit_price} onChange={(event) => setForm((current) => ({ ...current, unit_price: event.target.value }))} /></label>
            <label><span>Odometer (km, optional)</span><input type="number" min="0" step="0.1" value={form.odometer_km} onChange={(event) => setForm((current) => ({ ...current, odometer_km: event.target.value }))} /></label>
            <label><span>Notes (optional)</span><input maxLength={500} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></label>
            <div className="fleet-record-submit"><button className="fleet-record-primary" type="submit" disabled={submitting}>{submitting ? "Saving…" : "Save fuel record"}</button></div>
          </form>
        )}
      </article>

      <article className="fleet-record-panel">
        <div className="fleet-record-panel-heading fleet-record-list-heading">
          <div><h2>Recent refueling</h2><p>Up to 200 recorded refueling events</p></div>
          <div className="fuel-record-actions">
            <label className="fleet-record-filter"><span>Vehicle</span><select value={vehicleFilter} onChange={(event) => { setVehicleFilter(event.target.value); loadLogs(event.target.value); }}><option value="">All vehicles</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registration_number}</option>)}</select></label>
            <button className="fleet-record-secondary" onClick={exportCsv} disabled={!visibleLogs.length}><Download size={15} /> Export CSV</button>
          </div>
        </div>
        {loading ? (
          <p className="fleet-record-empty" role="status">Loading fuel records…</p>
        ) : visibleLogs.length === 0 ? (
          <p className="fleet-record-empty" role="status">{vehicleFilter ? "No fuel records match this vehicle." : "No fuel records have been recorded."}</p>
        ) : (
          <div className="fleet-record-table-wrap"><table className="fleet-record-table">
            <thead><tr><th>VEHICLE</th><th>REFUELED AT</th><th>QUANTITY</th><th>UNIT PRICE</th><th>TOTAL</th><th>ODOMETER</th><th>NOTES</th></tr></thead>
            <tbody>{visibleLogs.map((log) => (
              <tr key={log.id}>
                <td>{vehicles.find((vehicle) => vehicle.id === log.vehicle_id)?.registration_number ?? `Vehicle #${log.vehicle_id}`}</td>
                <td>{new Date(log.refueled_at).toLocaleString()}</td>
                <td>{Number(log.quantity).toLocaleString()} L</td>
                <td>{Number(log.unit_price).toFixed(4)}</td>
                <td>{Number(log.total_cost).toFixed(2)}</td>
                <td>{log.odometer_km == null ? "—" : `${Number(log.odometer_km).toLocaleString()} km`}</td>
                <td>{log.notes || "—"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </article>
    </section>
  );
}

export default FuelSection;
