import pytest
from fastapi.testclient import TestClient
from app.main import app

@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c

def test_health_check(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"

def test_admin_login(client):
    response = client.post("/api/auth/login", json={
        "email": "admin@fleetflow.com",
        "password": "admin123"
    })
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["role"] == "Administrator"

def test_get_vehicles_authenticated(client):
    # Login first
    login_res = client.post("/api/auth/login", json={
        "email": "admin@fleetflow.com",
        "password": "admin123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    response = client.get("/api/vehicles", headers=headers)
    assert response.status_code == 200
    vehicles = response.json()
    assert len(vehicles) >= 1
    assert any(v["registration_number"] == "AP39FF1024" for v in vehicles)

def test_route_optimization_fastest(client):
    login_res = client.post("/api/auth/login", json={
        "email": "admin@fleetflow.com",
        "password": "admin123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    response = client.post("/api/routes/optimize?origin=Vijayawada&destination=Hyderabad&strategy=Fastest", headers=headers)
    assert response.status_code == 200
    data = response.json()
    assert data["strategy"] == "Fastest"
    assert data["distance_km"] > 0
    assert len(data["waypoints"]) >= 2

def test_maintenance_categories(client):
    login_res = client.post("/api/auth/login", json={
        "email": "admin@fleetflow.com",
        "password": "admin123"
    })
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    response = client.get("/api/maintenance", headers=headers)
    assert response.status_code == 200
    records = response.json()
    assert len(records) >= 1
