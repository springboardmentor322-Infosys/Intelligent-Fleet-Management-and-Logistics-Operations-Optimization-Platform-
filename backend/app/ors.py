"""Optional: replace the straight lines between waypoints with real road geometry from OpenRouteService.

Set ORS_API_KEY to turn it on. Any failure (no key, no internet, quota, bad response) quietly keeps the modelled route.
Traffic is still modelled: OpenRouteService gives distance and free-flow time, not live traffic.
"""
import json, logging, os, urllib.request
from .routing import haversine

log = logging.getLogger("fleetflow.ors")
KEY = os.getenv("ORS_API_KEY")
_cache = {}  # (from, to) -> (points, km, free-flow hours); protects the free daily quota


def _leg(a, b):
    k = (round(a[0], 3), round(a[1], 3), round(b[0], 3), round(b[1], 3))
    if k not in _cache:
        req = urllib.request.Request(
            "https://api.openrouteservice.org/v2/directions/driving-hgv/geojson",
            data=json.dumps({"coordinates": [[a[1], a[0]], [b[1], b[0]]]}).encode(),  # ORS wants longitude first
            headers={"Authorization": KEY, "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            f = json.load(resp)["features"][0]
        pts = [[c[1], c[0]] for c in f["geometry"]["coordinates"]]
        pts = pts[:: max(1, len(pts) // 150)] + [pts[-1]]
        _cache[k] = (pts, f["properties"]["summary"]["distance"] / 1000, f["properties"]["summary"]["duration"] / 3600)
    return _cache[k]


def refine(route):
    if not KEY:
        return route
    try:
        points, segs, km, free_h = [], [], 0.0, 0.0
        for a, b in zip(route["points"], route["points"][1:]):
            g, d_km, h = _leg(a, b)
            raw = [haversine(g[i], g[i + 1]) for i in range(len(g) - 1)]
            scale = d_km / sum(raw) if sum(raw) else 1.0
            segs += [round(x * scale, 3) for x in raw]
            points += g if not points else g[1:]
            km += d_km; free_h += h
        free_model = route["duration_min"] - route["traffic_delay_min"]
        traffic = route["duration_min"] / free_model if free_model > 0 else 1.0  # keep the modelled rush-hour slowdown
        minutes = free_h * 60 * traffic
        return {**route, "points": points, "segs": segs, "distance_km": round(km, 1), "duration_min": round(minutes),
                "traffic_delay_min": round(minutes - free_h * 60), "fuel_l": round(route["fuel_l"] * km / max(route["distance_km"], 1), 1),
                "road_source": "openrouteservice"}
    except Exception:
        log.exception("OpenRouteService failed, using the modelled route")
        return route
