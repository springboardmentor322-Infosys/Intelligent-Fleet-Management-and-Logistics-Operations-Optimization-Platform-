"""Pretends to be a vehicle GPS tracker: posts positions to FleetFlow along a route. FOR DEVELOPMENT ONLY.

Run from the backend folder with the virtual environment active:
    python -m tools.simulate_tracker --key <device key> --origin Hyderabad --destination Bangalore

Register the vehicle's device in the app (GPS devices page) and tick "Test device" so its positions are
labelled as simulated. Schedule a trip on that vehicle with tracking "Vehicle GPS tracker", start it, then run this.
"""
import argparse
import json
import random
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

from app.routing import plan, position_at


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", default="http://localhost:8000", help="FleetFlow API address")
    ap.add_argument("--key", required=True, help="the device key shown once when the device was registered")
    ap.add_argument("--origin", required=True)
    ap.add_argument("--destination", required=True)
    ap.add_argument("--mode", default="fastest", help="route mode the trip uses")
    ap.add_argument("--interval", type=float, default=3.0, help="seconds between reports")
    ap.add_argument("--speedup", type=float, default=60.0, help="how many times faster than real driving (1 = real time)")
    args = ap.parse_args()

    route = plan(args.origin, args.destination, args.mode, datetime.now(timezone.utc))
    total = route["distance_km"]
    avg = total / (route["duration_min"] / 60)
    done = 0.0
    print(f"Simulated tracker: {args.origin} to {args.destination}, {total} km. Press Ctrl+C to stop.")
    while done < total:
        speed = max(5.0, avg * random.uniform(0.85, 1.1))
        done = min(total, done + speed * args.interval / 3600 * args.speedup)
        lat, lng = position_at(route["points"], route["segs"], done / total)
        payload = {
            "lat": round(lat + random.uniform(-0.0002, 0.0002), 6),
            "lng": round(lng + random.uniform(-0.0002, 0.0002), 6),
            "speed_kmh": round(speed, 1),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        req = urllib.request.Request(
            args.url.rstrip("/") + "/gps/ingest",
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json", "X-Device-Key": args.key},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                status = r.status
        except urllib.error.HTTPError as e:
            status = f"{e.code} {e.read().decode()[:150]}"
        except Exception as e:  # noqa: BLE001
            status = f"error {e}"
        print(f"{done / total:6.1%}  {payload['lat']:.4f}, {payload['lng']:.4f}  {speed:5.1f} km/h  -> {status}")
        time.sleep(args.interval)
    print("Reached the destination. Confirm delivery in the app to complete the trip.")


if __name__ == "__main__":
    main()
