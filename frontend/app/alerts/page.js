"use client";
import { useEffect } from "react";

// Maintenance alerts moved into the Maintenance page. Old links and notifications still arrive here.
export default function Alerts() {
  useEffect(() => { window.location.replace("/maintenance?tab=alerts"); }, []);
  return <p className="p-8 text-slate-500">Maintenance alerts are now a tab on the Maintenance page. Taking you there...</p>;
}
