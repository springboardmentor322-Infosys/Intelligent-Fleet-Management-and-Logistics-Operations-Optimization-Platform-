"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import api from "../../lib/api";
import NotificationBell from "./NotificationBell";

const STAFF = ["administrator", "fleet_manager", "dispatcher"];
const MANAGERS = ["administrator", "fleet_manager"];
// [key, address, label, roles that see it (null = everyone)]
const NAV = [
  ["dashboard", "/dashboard", "Dashboard", null], ["drivers", "/drivers", "Drivers", STAFF], ["shipments", "/shipments", "Shipments", null],
  ["trips", "/trips", "Trips", null], ["routes", "/routes", "Route planner", null], ["tracking", "/tracking", "Live tracking", null],
  ["devices", "/devices", "GPS devices", MANAGERS], ["my-trips", "/my-trips", "My trips", ["driver"]], ["profile", "/profile", "Profile", null],
  ["maintenance", "/maintenance", "Maintenance", MANAGERS], ["assignments", "/assignments", "Driver assignment", MANAGERS],
  ["fuel", "/fuel", "Fuel management", MANAGERS], ["analytics", "/analytics", "Operational analytics", MANAGERS], ["fleet-performance", "/fleet-performance", "Fleet performance", MANAGERS],
  ["reports", "/reports", "Reports", MANAGERS], ["notifications", "/notifications", "Notifications", null], ["settings", "/settings", "Settings", STAFF],
];
const ROLES = { administrator: "Administrator", fleet_manager: "Fleet Manager", dispatcher: "Dispatcher", driver: "Driver" };

export default function AppShell({ active, title, subtitle, children }) {
  const router = useRouter();
  const [me, setMe] = useState(null);
  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    api.get("/auth/me").then((r) => setMe(r.data)).catch(() => {});
  }, [router]);
  if (!me) return <p className="p-8 text-slate-500">Loading...</p>;
  const signOut = async () => { await api.post("/auth/logout").catch(() => {}); localStorage.removeItem("token"); router.push("/login"); };
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto bg-[#0b1f3a] p-4 text-slate-200 md:flex">
        <p className="mb-6 px-2 text-2xl font-extrabold text-white">Fleet<span className="text-sky-400">Flow</span></p>
        <nav className="space-y-1 text-sm">
          {NAV.filter(([, , , roles]) => !roles || roles.includes(me.role)).map(([k, href, label]) => (
            <a key={k} href={href} className={`block rounded-lg px-3 py-2 ${k === active ? "bg-blue-600 font-medium text-white" : "hover:bg-white/10"}`}>{label}</a>
          ))}
        </nav>
        <div className="mt-auto rounded-lg bg-white/5 p-3 text-sm">
          <a href="/profile" className="block font-medium text-white hover:underline">{me.full_name}</a>
          <p className="text-slate-400">{ROLES[me.role]}</p>
          <button onClick={signOut} className="mt-2 text-sky-300 hover:underline">Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 space-y-5 p-5 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-2xl font-bold">{title}</h1><p className="text-slate-500">{subtitle}</p></div>
          <NotificationBell />
        </div>
        {children(me)}
      </main>
    </div>
  );
}
