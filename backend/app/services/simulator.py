import math
import random
from typing import List, Dict

# Pre-defined corridors with realistic coordinates
CORRIDORS = {
    ("Vijayawada", "Hyderabad"): [
        (16.5062, 80.6480, "Vijayawada Hub"),
        (16.7850, 80.8440, "Nandigama Checkpoint"),
        (17.0005, 80.0032, "Kodad Bypass"),
        (17.1500, 79.6200, "Suryapet Toll"),
        (17.2200, 79.1600, "Narketpally Junction"),
        (17.3850, 78.4867, "Hyderabad Central Terminal")
    ],
    ("Hyderabad", "Bengaluru"): [
        (17.3850, 78.4867, "Hyderabad Terminal"),
        (16.7488, 77.9856, "Jadcherla Expressway"),
        (15.8281, 78.0373, "Kurnool Gateway"),
        (14.6819, 77.6006, "Anantapur Hub"),
        (13.6288, 77.5186, "Chikkaballapur Toll"),
        (12.9716, 77.5946, "Bengaluru Logistics Hub")
    ],
    ("Guntur", "Chennai"): [
        (16.3067, 80.4365, "Guntur Depot"),
        (15.5057, 80.0499, "Ongole Transit"),
        (14.4426, 79.9865, "Nellore Freight Plaza"),
        (13.6288, 79.4192, "Srikalahasti"),
        (13.0827, 80.2707, "Chennai Port Container Terminal")
    ],
    ("Vizag", "Vijayawada"): [
        (17.6868, 83.2185, "Visakhapatnam Harbor"),
        (17.0005, 81.8040, "Rajahmundry Bypass"),
        (16.7107, 81.0952, "Eluru Junction"),
        (16.5062, 80.6480, "Vijayawada Distribution Center")
    ]
}

def get_simulated_telemetry(vehicle_reg: str, progress_percent: float, corridor_key=("Vijayawada", "Hyderabad")) -> dict:
    waypoints = CORRIDORS.get(corridor_key, CORRIDORS[("Vijayawada", "Hyderabad")])
    total_segments = len(waypoints) - 1
    
    # Progress 0..100 maps to segments
    clamped = max(0.0, min(100.0, progress_percent))
    pos_float = (clamped / 100.0) * total_segments
    curr_seg = int(pos_float)
    if curr_seg >= total_segments:
        curr_seg = total_segments - 1
        sub_ratio = 1.0
    else:
        sub_ratio = pos_float - curr_seg

    start_pt = waypoints[curr_seg]
    end_pt = waypoints[curr_seg + 1]

    lat = start_pt[0] + (end_pt[0] - start_pt[0]) * sub_ratio
    lng = start_pt[1] + (end_pt[1] - start_pt[1]) * sub_ratio

    # Calculate heading
    dLat = end_pt[0] - start_pt[0]
    dLng = end_pt[1] - start_pt[1]
    heading = math.degrees(math.atan2(dLng, dLat)) % 360

    # Speed simulation based on status
    speed = random.uniform(58.0, 78.0) if clamped < 100.0 and clamped > 0 else 0.0
    engine_temp = random.uniform(84.0, 91.0)
    fuel_remaining = max(15.0, 90.0 - (clamped * 0.45))

    return {
        "vehicle_reg": vehicle_reg,
        "latitude": round(lat, 5),
        "longitude": round(lng, 5),
        "speed_kmh": round(speed, 1),
        "heading_deg": round(heading, 1),
        "fuel_level": round(fuel_remaining, 1),
        "engine_temp_c": round(engine_temp, 1),
        "current_waypoint": start_pt[2],
        "next_waypoint": end_pt[2],
        "progress": int(clamped)
    }
