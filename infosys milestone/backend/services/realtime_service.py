"""
FleetFlow - Real-Time Tracking Service (Pure-Python WebSocket + SSE)
Uses Python standard libraries (socket, threading, hashlib, base64, struct, queue)
to provide:
1. Authenticated RFC 6455 WebSocket server on WS_PORT for low-latency live GPS updates.
2. Thread-safe Server-Sent Events (SSE) pub/sub queues for single-port HTTP/Render streaming.
"""
import base64
import hashlib
import json
import queue
import socket
import struct
import threading
import urllib.parse
from datetime import datetime, timezone
from backend.auth import verify_access_token
from backend.config import SERVER_HOST, WS_PORT

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

# Connected SSE subscriber queues
_sse_lock = threading.Lock()
_sse_subscribers = set()

# Connected WebSocket client sockets
_ws_lock = threading.Lock()
_ws_clients = set()
_ws_server_started = False


def subscribe_sse():
    """Register a new SSE subscriber queue."""
    q = queue.Queue(maxsize=100)
    with _sse_lock:
        _sse_subscribers.add(q)
    return q


def unsubscribe_sse(q):
    """Remove an SSE subscriber queue."""
    with _sse_lock:
        _sse_subscribers.discard(q)


def _encode_ws_frame(message: str) -> bytes:
    """Encode a text message as an RFC 6455 WebSocket frame (opcode 0x1)."""
    payload = message.encode("utf-8")
    length = len(payload)
    header = bytearray([0x81])  # FIN=1, text frame
    if length <= 125:
        header.append(length)
    elif length <= 65535:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload


def broadcast_tracking_event(event_type: str, payload: dict):
    """
    Publish real-time GPS, ETA, or shipment progress updates to both:
    - Connected WebSocket clients
    - Connected SSE stream subscribers
    """
    envelope = {
        "event": event_type,
        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "data": payload
    }
    encoded_json = json.dumps(envelope)

    # 1. Push to SSE subscribers
    with _sse_lock:
        dead_queues = []
        for q in _sse_subscribers:
            try:
                q.put_nowait(encoded_json)
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait(encoded_json)
                except Exception:
                    dead_queues.append(q)
        for dq in dead_queues:
            _sse_subscribers.discard(dq)

    # 2. Push to WebSocket clients
    frame = _encode_ws_frame(encoded_json)
    with _ws_lock:
        dead_sockets = []
        for client_sock in _ws_clients:
            try:
                client_sock.sendall(frame)
            except Exception:
                dead_sockets.append(client_sock)
        for ds in dead_sockets:
            _ws_clients.discard(ds)
            try:
                ds.close()
            except Exception:
                pass


def _handle_ws_client(client_sock: socket.socket):
    """Perform RFC 6455 handshake with JWT authentication and keep connection alive."""
    try:
        client_sock.settimeout(10.0)
        raw_req = client_sock.recv(4096).decode("utf-8", errors="ignore")
        if not raw_req:
            client_sock.close()
            return

        lines = raw_req.split("\r\n")
        request_line = lines[0] if lines else ""
        parts = request_line.split(" ")
        path_with_query = parts[1] if len(parts) > 1 else "/"

        # Extract JWT token from query string (?token=...)
        parsed = urllib.parse.urlparse(path_with_query)
        query_params = urllib.parse.parse_qs(parsed.query)
        token = (query_params.get("token") or [""])[0]

        headers = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if not token:
            auth_hdr = headers.get("authorization", "")
            if auth_hdr.startswith("Bearer "):
                token = auth_hdr[7:].strip()

        # Verify JWT authentication
        try:
            user = verify_access_token(token)
        except Exception as exc:
            client_sock.sendall(b"HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n" + str(exc).encode())
            client_sock.close()
            return

        ws_key = headers.get("sec-websocket-key")
        if not ws_key:
            client_sock.sendall(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n")
            client_sock.close()
            return

        accept_val = base64.b64encode(
            hashlib.sha1((ws_key + WS_GUID).encode("utf-8")).digest()
        ).decode("utf-8")

        handshake_resp = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept_val}\r\n\r\n"
        )
        client_sock.sendall(handshake_resp.encode("utf-8"))
        client_sock.settimeout(None)

        with _ws_lock:
            _ws_clients.add(client_sock)

        # Send initial welcome acknowledgment
        welcome = json.dumps({
            "event": "connected",
            "user": user.get("username"),
            "role": user.get("role"),
            "message": "Authenticated WebSocket tracking stream active"
        })
        client_sock.sendall(_encode_ws_frame(welcome))

        # Read loop to handle client pings/closes
        while True:
            header = client_sock.recv(2)
            if not header or len(header) < 2:
                break
            opcode = header[0] & 0x0F
            masked = (header[1] & 0x80) != 0
            length = header[1] & 0x7F
            if length == 126:
                ext = client_sock.recv(2)
                if len(ext) < 2:
                    break
                length = struct.unpack("!H", ext)[0]
            elif length == 127:
                ext = client_sock.recv(8)
                if len(ext) < 8:
                    break
                length = struct.unpack("!Q", ext)[0]

            mask_key = client_sock.recv(4) if masked else b""
            payload = b""
            while len(payload) < length:
                chunk = client_sock.recv(length - len(payload))
                if not chunk:
                    break
                payload += chunk

            if opcode == 0x8:  # Close frame
                break
            elif opcode == 0x9:  # Ping -> send Pong
                client_sock.sendall(bytes([0x8A, 0x00]))
            elif opcode == 0x1 and masked and len(mask_key) == 4:
                # Decode text message (optional client heartbeat)
                decoded = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload)).decode("utf-8", errors="ignore")
                if decoded == "ping":
                    client_sock.sendall(_encode_ws_frame(json.dumps({"event": "pong"})))
    except Exception:
        pass
    finally:
        with _ws_lock:
            _ws_clients.discard(client_sock)
        try:
            client_sock.close()
        except Exception:
            pass


def start_websocket_server(host: str = SERVER_HOST, port: int = WS_PORT):
    """Start the pure-Python RFC 6455 WebSocket server in a daemon thread."""
    global _ws_server_started
    if _ws_server_started:
        return True

    def _serve():
        server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            server.bind((host, port))
            server.listen(32)
        except OSError:
            return

        while True:
            try:
                client_sock, _ = server.accept()
                t = threading.Thread(target=_handle_ws_client, args=(client_sock,), daemon=True)
                t.start()
            except Exception:
                break

    _ws_server_started = True
    thread = threading.Thread(target=_serve, daemon=True)
    thread.start()
    return True


def get_realtime_status():
    """Return active connection counts for monitoring."""
    with _ws_lock:
        ws_count = len(_ws_clients)
    with _sse_lock:
        sse_count = len(_sse_subscribers)
    return {
        "websocket_server_active": _ws_server_started,
        "websocket_port": WS_PORT,
        "websocket_clients": ws_count,
        "sse_clients": sse_count
    }
