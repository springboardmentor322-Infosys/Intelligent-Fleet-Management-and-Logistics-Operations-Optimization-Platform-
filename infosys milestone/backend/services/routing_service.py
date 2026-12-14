"""
FleetFlow - Route Optimization, Traffic-Aware Routing & ETA Service
Implemented using Python standard libraries (math, hashlib, json, datetime).
Supports:
- Haversine geodesic distance & waypoint generation
- Four route strategies: Shortest, Fastest, Traffic-Avoidance, Fuel-Efficient
- Traffic-aware route recalculation & alternative recommendation
- Real-time ETA calculation and delay detection
"""
import math
import json
import hashlib
from datetime import datetime, timedelta, timezone

# Known logistics hub coordinates (latitude, longitude)
HUB_COORDINATES = {
    "chicago": (41.8781, -87.6298),
    "detroit": (42.3314, -83.0458),
    "dallas": (32.7767, -96.7970),
    "fort worth": (32.7555, -97.3308),
    "san francisco": (37.7749, -122.4194),
    "san jose": (37.3382, -121.8863),
    "los angeles": (34.0522, -118.2437),
    "phoenix": (33.4484, -112.0740),
    "atlanta": (33.7490, -84.3880),
    "charlotte": (35.2271, -80.8431),
    "new york": (40.7128, -74.0060),
    "newark": (40.7357, -74.1724),
    "boston": (42.3601, -71.0589),
    "seattle": (47.6062, -122.3321),
    "portland": (45.5152, -122.6784),
    "miami": (25.7617, -80.1918),
    "orlando": (28.5383, -81.3792),
    "houston": (29.7604, -95.3698),
    "austin": (30.2672, -97.7431),
    "denver": (39.7392, -104.9903),
    "salt lake city": (40.7608, -111.8910),
    "memphis": (35.1495, -90.0490),
    "louisville": (38.2527, -85.7585),
    "indianapolis": (39.7684, -86.1581),
    "columbus": (39.9612, -82.9988),
    "st louis": (38.6270, -90.1994),
    "kansas city": (39.0997, -94.5786),
    "mumbai": (19.0760, 72.8777),
    "pune": (18.5204, 73.8567),
    "bengaluru": (12.9716, 77.5946),
    "delhi": (28.7041, 77.1025),
    "chennai": (13.0827, 80.2707),
    "hyderabad": (17.3850, 78.4867),
}


def resolve_coordinates(place_name: str):
    """
    Resolve a city/hub name into (lat, lng) coordinates.
    Falls back to a deterministic coordinate inside continental bounds
    so custom origin/destination names still compute consistent routes.
    """
    if not place_name:
        return (41.8781, -87.6298)
    lower = place_name.lower()
    for city, coords in HUB_COORDINATES.items():
        if city in lower:
            return coords

    # Deterministic fallback hash-based coordinate in US central corridor
    digest = hashlib.sha256(lower.encode("utf-8")).hexdigest()
    lat_offset = (int(digest[:6], 16) % 1400) / 100.0  # 0..14 deg
    lng_offset = (int(digest[6:12], 16) % 3500) / 100.0  # 0..35 deg
    return (round(30.0 + lat_offset, 4), round(-118.0 + lng_offset, 4))


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * (math.sin(d_lambda / 2.0) ** 2)
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return max(5.0, round(r * c, 2))


def generate_waypoints(origin_lat, origin_lng, dest_lat, dest_lng, lateral_curve=0.0, steps=6):
    """
    Generate smooth intermediate GPS waypoints between origin and destination.
    lateral_curve offsets the midpoint perpendicular-ish to represent distinct corridors.
    """
    points = []
    for i in range(steps + 1):
        t = i / float(steps)
        # Parabolic arc offset so alternatives don't overlap on the map
        arc = math.sin(math.pi * t) * lateral_curve
        lat = origin_lat + (dest_lat - origin_lat) * t + arc
        lng = origin_lng + (dest_lng - origin_lng) * t - arc * 0.65
        points.append([round(lat, 5), round(lng, 5)])
    return points


def _traffic_profile(origin: str, destination: str, seed_boost: int = 0):
    """
    Compute realistic traffic corridor congestion factors deterministically
    or boosted during simulated traffic spike refreshes.
    """
    key = f"{origin.lower()}->{destination.lower()}:{seed_boost}"
    h = int(hashlib.md5(key.encode("utf-8")).hexdigest()[:8], 16)
    corridor_congestion = ((h % 35) + seed_boost) / 100.0  # 0.00 to ~0.65
    return min(0.75, corridor_congestion)


def build_route_alternatives(origin: str, destination: str, traffic_spike: int = 0):
    """
    Generate the 4 required route options between origin and destination:
    1. Shortest Route (lowest distance)
    2. Fastest Route (lowest traffic-adjusted travel time)
    3. Traffic-Avoidance Route (bypasses main congestion corridor)
    4. Fuel-Efficient Route (steady cruising speed, minimal elevation/stop-go penalty)
    """
    o_lat, o_lng = resolve_coordinates(origin)
    d_lat, d_lng = resolve_coordinates(destination)
    straight_km = haversine_km(o_lat, o_lng, d_lat, d_lng)

    # Road factor ~1.18x geodesic distance
    base_road_km = round(straight_km * 1.18, 2)
    congestion = _traffic_profile(origin, destination, seed_boost=traffic_spike)

    # 1. Shortest Route (direct highway/arterial, suffers corridor traffic)
    shortest_dist = round(base_road_km * 1.00, 2)
    shortest_base_min = round((shortest_dist / 72.0) * 60.0, 1)
    shortest_delay = round(shortest_base_min * (congestion + 0.12), 1)
    shortest_total = round(shortest_base_min + shortest_delay, 1)
    shortest_fuel = round(shortest_dist * 0.29 * (1.0 + congestion * 0.25), 2)

    # 2. Fastest Route (interstate bypass, slightly longer distance, higher average speed)
    fastest_dist = round(base_road_km * 1.06, 2)
    fastest_base_min = round((fastest_dist / 88.0) * 60.0, 1)
    fastest_delay = round(fastest_base_min * max(0.04, congestion * 0.45), 1)
    fastest_total = round(fastest_base_min + fastest_delay, 1)
    fastest_fuel = round(fastest_dist * 0.31, 2)

    # 3. Traffic-Avoidance Route (outer beltway, avoids congestion almost entirely)
    avoid_dist = round(base_road_km * 1.13, 2)
    avoid_base_min = round((avoid_dist / 82.0) * 60.0, 1)
    avoid_delay = round(avoid_base_min * 0.03, 1)
    avoid_total = round(avoid_base_min + avoid_delay, 1)
    avoid_fuel = round(avoid_dist * 0.28, 2)

    # 4. Fuel-Efficient Route (flat eco-corridor, moderate speed 70 km/h)
    eco_dist = round(base_road_km * 1.04, 2)
    eco_base_min = round((eco_dist / 70.0) * 60.0, 1)
    eco_delay = round(eco_base_min * max(0.05, congestion * 0.35), 1)
    eco_total = round(eco_base_min + eco_delay, 1)
    eco_fuel = round(eco_dist * 0.23, 2)

    def _level(delay, base):
        ratio = delay / max(1.0, base)
        if ratio >= 0.35:
            return "Severe"
        if ratio >= 0.20:
            return "Heavy"
        if ratio >= 0.10:
            return "Moderate"
        return "Low"

    stamp = datetime.now(timezone.utc).strftime("%H%M%S")
    prefix = hashlib.md5(f"{origin}-{destination}".encode()).hexdigest()[:4].upper()

    options = [
        {
            "route_code": f"RT-{prefix}-SH-{stamp}",
            "origin": origin,
            "destination": destination,
            "origin_lat": o_lat,
            "origin_lng": o_lng,
            "dest_lat": d_lat,
            "dest_lng": d_lng,
            "route_type": "Shortest Route",
            "distance_km": shortest_dist,
            "base_duration_min": shortest_base_min,
            "traffic_delay_min": shortest_delay,
            "estimated_duration_min": shortest_total,
            "estimated_fuel_liters": shortest_fuel,
            "traffic_level": _level(shortest_delay, shortest_base_min),
            "waypoints": generate_waypoints(o_lat, o_lng, d_lat, d_lng, lateral_curve=0.08),
        },
        {
            "route_code": f"RT-{prefix}-FA-{stamp}",
            "origin": origin,
            "destination": destination,
            "origin_lat": o_lat,
            "origin_lng": o_lng,
            "dest_lat": d_lat,
            "dest_lng": d_lng,
            "route_type": "Fastest Route",
            "distance_km": fastest_dist,
            "base_duration_min": fastest_base_min,
            "traffic_delay_min": fastest_delay,
            "estimated_duration_min": fastest_total,
            "estimated_fuel_liters": fastest_fuel,
            "traffic_level": _level(fastest_delay, fastest_base_min),
            "waypoints": generate_waypoints(o_lat, o_lng, d_lat, d_lng, lateral_curve=-0.22),
        },
        {
            "route_code": f"RT-{prefix}-TA-{stamp}",
            "origin": origin,
            "destination": destination,
            "origin_lat": o_lat,
            "origin_lng": o_lng,
            "dest_lat": d_lat,
            "dest_lng": d_lng,
            "route_type": "Traffic-Avoidance Route",
            "distance_km": avoid_dist,
            "base_duration_min": avoid_base_min,
            "traffic_delay_min": avoid_delay,
            "estimated_duration_min": avoid_total,
            "estimated_fuel_liters": avoid_fuel,
            "traffic_level": _level(avoid_delay, avoid_base_min),
            "waypoints": generate_waypoints(o_lat, o_lng, d_lat, d_lng, lateral_curve=0.38),
        },
        {
            "route_code": f"RT-{prefix}-FE-{stamp}",
            "origin": origin,
            "destination": destination,
            "origin_lat": o_lat,
            "origin_lng": o_lng,
            "dest_lat": d_lat,
            "dest_lng": d_lng,
            "route_type": "Fuel-Efficient Route",
            "distance_km": eco_dist,
            "base_duration_min": eco_base_min,
            "traffic_delay_min": eco_delay,
            "estimated_duration_min": eco_total,
            "estimated_fuel_liters": eco_fuel,
            "traffic_level": _level(eco_delay, eco_base_min),
            "waypoints": generate_waypoints(o_lat, o_lng, d_lat, d_lng, lateral_curve=-0.42),
        },
    ]

    # Mark the fastest overall route as recommended
    best_idx = min(range(len(options)), key=lambda i: options[i]["estimated_duration_min"])
    for idx, opt in enumerate(options):
        opt["is_recommended"] = 1 if idx == best_idx else 0
        opt["waypoints_json"] = json.dumps(opt["waypoints"])

    return options


def calculate_eta_timestamp(remaining_duration_min: float, base_time: datetime = None) -> str:
    """Return ISO-8601 UTC timestamp for ETA given remaining minutes."""
    now = base_time or datetime.now(timezone.utc)
    eta_dt = now + timedelta(minutes=max(1.0, float(remaining_duration_min)))
    return eta_dt.strftime("%Y-%m-%d %H:%M:%S")


def evaluate_traffic_reroute(current_route: dict, traffic_spike: int = 35):
    """
    Simulate updated traffic conditions on the current route and check if
    an alternative offers a meaningful improvement (>= 8% or >= 10 minutes saved).
    """
    alternatives = build_route_alternatives(
        current_route["origin"],
        current_route["destination"],
        traffic_spike=traffic_spike
    )

    # Simulate congestion worsening on the current route's type
    current_type = current_route.get("route_type", "Shortest Route")
    updated_current = next(
        (r for r in alternatives if r["route_type"] == current_type),
        alternatives[0]
    )
    # Apply extra incident delay to current route if it isn't already Traffic-Avoidance
    if current_type != "Traffic-Avoidance Route":
        extra_delay = round(updated_current["base_duration_min"] * 0.30, 1)
        updated_current["traffic_delay_min"] = round(updated_current["traffic_delay_min"] + extra_delay, 1)
        updated_current["estimated_duration_min"] = round(
            updated_current["base_duration_min"] + updated_current["traffic_delay_min"], 1
        )
        updated_current["traffic_level"] = "Heavy" if extra_delay < 40 else "Severe"

    best_alt = min(alternatives, key=lambda r: r["estimated_duration_min"])
    time_saved = round(updated_current["estimated_duration_min"] - best_alt["estimated_duration_min"], 1)
    improvement_pct = round(
        (time_saved / max(1.0, updated_current["estimated_duration_min"])) * 100.0, 1
    )

    should_reroute = (best_alt["route_type"] != current_type) and (time_saved >= 8.0 or improvement_pct >= 8.0)

    return {
        "current_updated": updated_current,
        "recommended_alternative": best_alt,
        "all_alternatives": alternatives,
        "time_saved_min": max(0.0, time_saved),
        "improvement_pct": max(0.0, improvement_pct),
        "should_reroute": should_reroute,
        "new_eta": calculate_eta_timestamp(
            best_alt["estimated_duration_min"] if should_reroute else updated_current["estimated_duration_min"]
        )
    }
