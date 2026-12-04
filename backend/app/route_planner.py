import json
import math
import os
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from fastapi import HTTPException


def calculate_route(
    origin_latitude: float,
    origin_longitude: float,
    destination_latitude: float,
    destination_longitude: float,
    preference: str,
) -> dict:
    provider_url = os.getenv(
        "OSRM_ROUTING_URL",
        "https://router.project-osrm.org/route/v1/driving",
    ).rstrip("/")
    coordinates = (
        f"{origin_longitude},{origin_latitude};"
        f"{destination_longitude},{destination_latitude}"
    )
    url = (
        f"{provider_url}/{quote(coordinates, safe=';,')}"
        f"?overview=simplified&geometries=geojson&steps=false&alternatives=true"
    )
    request = Request(url, headers={"User-Agent": "FleetFlow/1.0"})

    try:
        with urlopen(request, timeout=12) as response:
            payload = json.loads(response.read())
    except (
        HTTPError,
        URLError,
        TimeoutError,
        OSError,
        UnicodeDecodeError,
        json.JSONDecodeError,
    ) as exc:
        raise HTTPException(
            status_code=503,
            detail="Routing provider is unavailable. No route or ETA was generated.",
        ) from exc

    if not isinstance(payload, dict):
        raise HTTPException(status_code=503, detail="Routing provider returned invalid data.")
    routes = payload.get("routes", [])
    if payload.get("code") != "Ok" or not routes:
        raise HTTPException(
            status_code=422,
            detail="The routing provider could not find a route for these coordinates.",
        )

    if preference == "shortest":
        if len(routes) < 2:
            raise HTTPException(
                status_code=422,
                detail=(
                    "This routing provider did not return route alternatives, so "
                    "the shortest route cannot be verified. Select fastest or "
                    "configure a provider that returns alternatives."
                ),
            )
        try:
            selected = min(routes, key=lambda route: route["distance"])
        except (KeyError, TypeError) as exc:
            raise HTTPException(
                status_code=503,
                detail="Routing provider returned incomplete route data.",
            ) from exc
    else:
        try:
            selected = min(routes, key=lambda route: route["duration"])
        except (KeyError, TypeError) as exc:
            raise HTTPException(
                status_code=503,
                detail="Routing provider returned incomplete route data.",
            ) from exc

    try:
        distance = float(selected["distance"])
        duration = float(selected["duration"])
        route_geometry = selected["geometry"]
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=503,
            detail="Routing provider returned incomplete route data.",
        ) from exc
    if (
        not math.isfinite(distance)
        or not math.isfinite(duration)
        or distance < 0
        or duration < 0
    ):
        raise HTTPException(
            status_code=503,
            detail="Routing provider returned invalid distance or duration data.",
        )
    coordinates = (
        route_geometry.get("coordinates")
        if isinstance(route_geometry, dict)
        and route_geometry.get("type") == "LineString"
        else None
    )
    if not isinstance(coordinates, list) or len(coordinates) < 2:
        raise HTTPException(
            status_code=503,
            detail="Routing provider returned invalid route geometry.",
        )
    if any(
        not isinstance(point, list)
        or len(point) < 2
        or not all(isinstance(value, (int, float)) and math.isfinite(value) for value in point[:2])
        or not -180 <= point[0] <= 180
        or not -90 <= point[1] <= 90
        for point in coordinates
    ):
        raise HTTPException(
            status_code=503,
            detail="Routing provider returned invalid route geometry.",
        )
    geometry = json.dumps(route_geometry, separators=(",", ":"))
    return {
        "distance_meters": distance,
        "duration_seconds": duration,
        "route_geometry": geometry,
        "provider": "OSRM",
        "preference": preference,
    }
