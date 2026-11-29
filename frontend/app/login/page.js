"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import api from "../../lib/api";

const errText = (e) => {
  const d = e?.response?.data?.detail;
  return Array.isArray(d) ? d.map((x) => x.msg).join(", ") : d || "Could not reach the server.";
};

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ email: "", password: "", full_name: "", role: "driver", phone: "", license_number: "", license_expiry: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    setError(""); setNotice(""); setBusy(true);
    try {
      if (mode === "register") {
        const { data } = await api.post("/auth/register", { ...f, phone: f.phone || undefined, license_number: f.role === "driver" ? f.license_number : undefined, license_expiry: f.role === "driver" && f.license_expiry ? f.license_expiry : undefined });
        if (data.approval_status === "pending") {
          setNotice("Request submitted. You can sign in once an administrator approves your manager account.");
          setMode("login"); setF({ ...f, password: "" }); setBusy(false);
          return;
        }
      }
      const { data } = await api.post("/auth/login", { email: f.email, password: f.password });
      localStorage.setItem("token", data.access_token);
      const start = data.user?.start_page;
      router.push(typeof start === "string" && start.startsWith("/") ? start : "/dashboard");
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  };

  const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200";
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-end bg-gradient-to-br from-[#0b1f3a] to-blue-700 p-12 text-white lg:flex">
        <h1 className="text-5xl font-extrabold leading-tight">Move Smarter.<br /><span className="text-sky-300">Manage Further.</span></h1>
        <p className="mt-4 max-w-md text-blue-100">Vehicles, drivers and assignments in one fleet workspace.</p>
      </div>
      <div className="grid place-items-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-3xl font-bold">{mode === "login" ? "Sign in to FleetFlow" : "Create your account"}</h2>
          <div className="mt-6 space-y-4">
            {mode === "register" && (
              <label className="block text-sm font-medium">Full name<input className={input} value={f.full_name} onChange={set("full_name")} /></label>
            )}
            <label className="block text-sm font-medium">Email<input type="email" className={input} value={f.email} onChange={set("email")} /></label>
            {mode === "register" && (
              <label className="block text-sm font-medium">Phone (optional)<input type="tel" className={input} value={f.phone} onChange={set("phone")} /></label>
            )}
            <label className="block text-sm font-medium">Password<input type="password" className={input} value={f.password} onChange={set("password")} /></label>
            {mode === "register" && (
              <label className="block text-sm font-medium">Role
                <select className={input} value={f.role} onChange={set("role")}>
                  <option value="driver">Driver</option>
                  <option value="dispatcher">Dispatcher</option>
                  <option value="fleet_manager">Fleet Manager (needs admin approval)</option>
                </select>
              </label>
            )}
            {mode === "register" && f.role === "driver" && (
              <>
                <label className="block text-sm font-medium">Driving license number<input className={input} value={f.license_number} onChange={set("license_number")} /></label>
                <label className="block text-sm font-medium">License expiry (optional)<input type="date" className={input} value={f.license_expiry} onChange={set("license_expiry")} /></label>
              </>
            )}
            {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{notice}</p>}
            <p role="alert" className="min-h-5 text-sm text-red-600">{error}</p>
            <button onClick={submit} disabled={busy} className="w-full rounded-lg bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Register"}
            </button>
          </div>
          <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); setNotice(""); }} className="mt-4 text-sm text-blue-600 hover:underline">
            {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
          </button>
        </div>
      </div>
    </div>
  );
}
