import asyncio
from dataclasses import dataclass

from fastapi import WebSocket, WebSocketDisconnect

from app.models import User


@dataclass
class Connection:
    websocket: WebSocket
    user_id: int
    role: str
    driver_id: int | None


class UpdateConnections:
    def __init__(self):
        self._clients: dict[int, Connection] = {}
        self._lock = asyncio.Lock()

    async def connect(
        self,
        websocket: WebSocket,
        user: User,
        driver_id: int | None,
    ) -> int:
        await websocket.accept()
        connection_id = id(websocket)
        async with self._lock:
            self._clients[connection_id] = Connection(
                websocket=websocket,
                user_id=user.id,
                role=user.role,
                driver_id=driver_id,
            )
        return connection_id

    async def disconnect(self, connection_id: int) -> None:
        async with self._lock:
            self._clients.pop(connection_id, None)

    async def publish(self, event: dict) -> None:
        async with self._lock:
            clients = list(self._clients.items())

        stale_connections = []
        for connection_id, client in clients:
            if client.role == "DRIVER":
                if client.driver_id is None or event.get("driver_id") != client.driver_id:
                    continue
            try:
                await client.websocket.send_json(event)
            except (RuntimeError, OSError, WebSocketDisconnect):
                stale_connections.append(connection_id)

        for connection_id in stale_connections:
            await self.disconnect(connection_id)


updates = UpdateConnections()
