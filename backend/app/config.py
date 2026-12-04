import os
from urllib.parse import urlsplit


DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)


def get_cors_origins(value: str | None = None) -> list[str]:
    configured_value = os.getenv("CORS_ORIGINS") if value is None else value
    if configured_value is None:
        return list(DEFAULT_CORS_ORIGINS)

    origins = []
    for item in configured_value.split(","):
        origin = item.strip().rstrip("/")
        if not origin:
            continue
        parsed = urlsplit(origin)
        if (
            origin == "*"
            or parsed.scheme not in {"http", "https"}
            or not parsed.netloc
            or parsed.path
            or parsed.query
            or parsed.fragment
            or parsed.username
            or parsed.password
        ):
            raise ValueError("CORS_ORIGINS must contain valid HTTP(S) origins only.")
        if origin not in origins:
            origins.append(origin)
    return origins
