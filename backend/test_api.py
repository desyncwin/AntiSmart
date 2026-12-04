import base64
from fastapi.testclient import TestClient
from main import app

# Valid minimal 1x1 transparent PNG bytes
VALID_1X1_PNG_B64 = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def test_health_security_headers_and_seed():
    with TestClient(app) as c:
        res = c.get("/api/health")
        assert res.status_code == 200
        assert res.headers.get("X-Content-Type-Options") == "nosniff"
        assert res.headers.get("X-Frame-Options") == "SAMEORIGIN"
        data = res.json()
        assert data["status"] == "ok"
        assert "is_llm" in data

        issues = c.get("/api/issues").json()
        assert len(issues) >= 18
        demo_issues = [i for i in issues if i["is_demo"]]
        assert len(demo_issues) == 18

        analytics = c.get("/api/analytics").json()
        assert analytics["total"] == len(issues)
        assert analytics["demo_count"] == 18
        assert len(analytics["daily_trend"]) == 7
        assert len(analytics["by_category"]) == 6


def test_demo_data_protected_from_deletion():
    with TestClient(app) as c:
        login_res = c.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
        assert login_res.status_code == 200
        token = login_res.json()["token"]

        # Find a seeded demo issue (e.g., KZO-2026-001)
        issues = c.get("/api/issues").json()
        demo_issue = next(i for i in issues if i["ticket_code"] == "KZO-2026-001")

        del_res = c.delete(
            f"/api/issues/{demo_issue['id']}",
            headers={"Authorization": f"Bearer {token}", "Accept-Language": "kz"},
        )
        assert del_res.status_code == 403
        assert "қорғалған" in del_res.json()["detail"]


def test_image_upload_security_validation():
    with TestClient(app) as c:
        # 1. Reject SVG upload (XSS vector)
        svg_payload = "data:image/svg+xml;base64," + base64.b64encode(b"<svg><script>alert(1)</script></svg>").decode()
        bad_svg = c.post(
            "/api/issues",
            json={
                "description": "Яма на дороге возле перекрестка Коркыт Ата",
                "latitude": 44.8465,
                "longitude": 65.4940,
                "address": "ул. Коркыт Ата, 75",
                "photo_base64": svg_payload,
                "lang": "ru",
            },
        )
        assert bad_svg.status_code == 400

        # 2. Reject spoofed PNG header with arbitrary text bytes
        spoofed_png = "data:image/png;base64," + base64.b64encode(b"not-a-real-png-file-header-at-all").decode()
        bad_png = c.post(
            "/api/issues",
            json={
                "description": "Яма на дороге возле перекрестка Коркыт Ата",
                "latitude": 44.8465,
                "longitude": 65.4940,
                "address": "ул. Коркыт Ата, 75",
                "photo_base64": spoofed_png,
                "lang": "kz",
            },
        )
        assert bad_png.status_code == 400

        # 3. Accept valid real PNG upload, then clean up user-created test record
        good_res = c.post(
            "/api/issues",
            json={
                "description": "Тестовое обращение: глубокая яма на дороге по ул. Коркыт Ата.",
                "latitude": 44.8465,
                "longitude": 65.4940,
                "address": "ул. Коркыт Ата, 75",
                "photo_base64": VALID_1X1_PNG_B64,
                "lang": "ru",
            },
        )
        assert good_res.status_code == 201
        created = good_res.json()
        assert created["is_demo"] is False
        assert created["photo_url"].startswith("/uploads/upload-")

        token = c.post("/api/auth/login", json={"username": "admin", "password": "admin123"}).json()["token"]
        del_res = c.delete(f"/api/issues/{created['id']}", headers={"Authorization": f"Bearer {token}"})
        assert del_res.status_code == 200


def test_admin_auth_update_and_logout_revocation():
    with TestClient(app) as c:
        # Localized 401 in Kazakh
        bad_login = c.post(
            "/api/auth/login",
            headers={"Accept-Language": "kz"},
            json={"username": "admin", "password": "wrong-password"},
        )
        assert bad_login.status_code == 401
        assert "қате" in bad_login.json()["detail"]

        # Valid login
        login_res = c.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
        assert login_res.status_code == 200
        token = login_res.json()["token"]

        # Logout revokes token immediately
        logout_res = c.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
        assert logout_res.status_code == 200

        me_after_logout = c.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me_after_logout.status_code == 401
