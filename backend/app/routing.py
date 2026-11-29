import heapq, math, zlib
from datetime import timedelta, timezone
from .locations import LOCATIONS

IST = timezone(timedelta(hours=5, minutes=30))
K_NEAREST = 5
MODES = ("shortest", "fastest", "traffic_avoidance", "fuel_efficient")
HERE = "Current position"


def haversine(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def _build_graph():
    adj = {n: set() for n in LOCATIONS}
    for u in LOCATIONS:
        for v in sorted((v for v in LOCATIONS if v != u), key=lambda v: haversine(LOCATIONS[u][:2], LOCATIONS[v][:2]))[:K_NEAREST]:
            adj[u].add(v); adj[v].add(u)
    return adj


ADJ = _build_graph()


def rush(hour):
    """How busy roads are at this local hour (0..1)."""
    if 7 <= hour < 10 or 17 <= hour < 20:
        return 1.0
    return 0.4 if 10 <= hour < 17 else 0.1


def _road(u, v):
    """Per-road character (winding factor and free-flow speed), stable for each pair of places."""
    a, b = sorted((u, v))
    k1, k2 = zlib.crc32(f"{a}|{b}".encode()) % 1000 / 1000, zlib.crc32(f"{b}|{a}".encode()) % 1000 / 1000
    return 1.10 + 0.45 * k1, 50 + 35 * k2


def edge(u, v, hour, nodes):
    """Returns (km, hours with traffic, litres of fuel, free-flow hours) for one road segment."""
    winding, free_kmh = _road(u, v)
    d = haversine(nodes[u][:2], nodes[v][:2]) * winding
    congestion = (nodes[u][2] + nodes[v][2]) / 2
    slow = 1 + 0.7 * congestion * rush(hour)          # traffic multiplier on travel time
    speed = free_kmh / slow
    fuel = d * 0.30 * (1 + ((speed - 65) / 65) ** 2)  # stop-go and very fast driving both burn more
    return d, d / free_kmh * slow, fuel, d / free_kmh


def plan(origin, dest, mode, depart, start=None):
    """Cheapest route by mode. Pass start=(lat, lng) to plan from a vehicle that is between cities."""
    nodes, adj = LOCATIONS, ADJ
    if start:
        nearest = sorted(LOCATIONS, key=lambda c: haversine(start, LOCATIONS[c][:2]))[:3]
        nodes = {**LOCATIONS, HERE: (start[0], start[1], 0.3)}
        adj = {**ADJ, HERE: set(nearest) | {dest}}
        origin = HERE
    t = depart.astimezone(IST)
    hour = t.hour + t.minute / 60

    def cost(u, v):
        d, h, f, _ = edge(u, v, hour, nodes)
        if mode == "shortest":
            return d
        if mode == "fuel_efficient":
            return f
        if mode == "traffic_avoidance":  # fastest, plus a heavy penalty for cutting through congested cities
            return h + (1.5 if v != dest and nodes[v][2] >= 0.7 else 0)
        return h

    best, prev, pq = {origin: 0.0}, {}, [(0.0, origin)]
    while pq:
        c, u = heapq.heappop(pq)
        if u == dest:
            break
        if c > best.get(u, float("inf")):
            continue
        for v in adj[u]:
            nc = c + cost(u, v)
            if nc < best.get(v, float("inf")):
                best[v], prev[v] = nc, u
                heapq.heappush(pq, (nc, v))
    path = [dest]
    while path[-1] != origin:
        path.append(prev[path[-1]])
    path.reverse()
    segs, km, hrs, fuel, free = [], 0.0, 0.0, 0.0, 0.0
    for a, b in zip(path, path[1:]):
        d, h, f, fr = edge(a, b, hour, nodes)
        segs.append(round(d, 1)); km += d; hrs += h; fuel += f; free += fr
    return {"mode": mode, "path": path, "points": [list(nodes[n][:2]) for n in path], "segs": segs, "distance_km": round(km, 1),
            "duration_min": round(hrs * 60), "traffic_delay_min": round((hrs - free) * 60), "fuel_l": round(fuel, 1), "road_source": "model"}


def compare(origin, dest, depart, start=None):
    return [plan(origin, dest, m, depart, start) for m in MODES]


def position_at(points, segs, progress):
    total, target, acc = sum(segs), max(0.0, min(1.0, progress)) * sum(segs), 0.0
    for i, s in enumerate(segs):
        if acc + s >= target or i == len(segs) - 1:
            f = 0 if s == 0 else min(1.0, (target - acc) / s)
            a, b = points[i], points[i + 1]
            return a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
        acc += s


def progress_along(points, segs, lat, lng):
    """Project a GPS fix onto the route. Returns (progress 0..1, distance from the route in km)."""
    total, acc, best = sum(segs), 0.0, (float("inf"), 0.0)
    if total == 0:
        return 0.0, 0.0
    k = math.cos(math.radians(lat))
    for i, s in enumerate(segs):
        a, b = points[i], points[i + 1]
        ax, ay, bx, by, px, py = a[1] * k, a[0], b[1] * k, b[0], lng * k, lat
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        f = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
        d = math.hypot(px - (ax + f * dx), py - (ay + f * dy)) * 111.0
        if d < best[0]:
            best = (d, (acc + f * s) / total)
        acc += s
    return best[1], best[0]


def remaining_path(route, progress):
    """City names still ahead on a modelled route."""
    target, acc = progress * sum(route["segs"]), 0.0
    for i, s in enumerate(route["segs"]):
        acc += s
        if acc >= target:
            return route["path"][i + 1:]
    return route["path"][-1:]


def evaluate_path(names, start, depart):
    """(minutes, km) to drive from `start` through the given cities under the traffic at `depart`."""
    t = depart.astimezone(IST)
    hour = t.hour + t.minute / 60
    nodes = {**LOCATIONS, HERE: (start[0], start[1], 0.3)}
    seq, hrs, km = [HERE] + list(names), 0.0, 0.0
    for a, b in zip(seq, seq[1:]):
        d, h, _, _ = edge(a, b, hour, nodes)
        km += d; hrs += h
    return round(hrs * 60), round(km, 1)


def nearest_place(lat, lng):
    """(city name, km away) of the closest known city."""
    name = min(LOCATIONS, key=lambda c: haversine((lat, lng), LOCATIONS[c][:2]))
    return name, round(haversine((lat, lng), LOCATIONS[name][:2]))
