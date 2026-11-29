"""Parsing helpers for tracker data. Pure Python so they are easy to test."""
import re
from datetime import datetime, timezone

KNOTS_TO_KMH = 1.852  # Traccar reports speed in knots


def parse_time(value):
    """ISO 8601 text (any common timezone style) or epoch seconds/milliseconds -> aware UTC datetime. None if empty."""
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000 if value > 1e11 else value, tz=timezone.utc)
    text = str(value).strip().replace("Z", "+00:00")
    text = re.sub(r"([+-]\d{2})(\d{2})$", r"\1:\2", text)  # +0000 -> +00:00
    dt = datetime.fromisoformat(text)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def traccar_to_fix(payload):
    """(device_uid, lat, lng, speed_kmh, recorded_at, valid) from a Traccar position-forwarding body.
    Raises KeyError, TypeError or ValueError when the body is not a usable position."""
    pos, dev = payload.get("position"), payload.get("device")
    if not isinstance(pos, dict) or not isinstance(dev, dict):
        raise ValueError("expected a Traccar position forward with 'position' and 'device'")
    uid = dev.get("uniqueId")
    if not uid:
        raise ValueError("missing device uniqueId")
    lat, lng = float(pos["latitude"]), float(pos["longitude"])
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ValueError("coordinates out of range")
    speed = min(250.0, max(0.0, float(pos.get("speed") or 0.0) * KNOTS_TO_KMH))
    return str(uid), lat, lng, speed, parse_time(pos.get("fixTime") or pos.get("deviceTime")), bool(pos.get("valid", True))
