from pathlib import Path

import httpx
import pytest

from app.config import get_settings
from app.main import create_app


def _make_spa_dir(tmp_path: Path) -> tuple[Path, Path]:
    static_dir = tmp_path / "static"
    assets_dir = static_dir / "assets"
    assets_dir.mkdir(parents=True)

    (static_dir / "index.html").write_text(
        "<!doctype html><html><body><div id='root'>SPA</div></body></html>",
        encoding="utf-8",
    )
    (assets_dir / "app-123.js").write_text("console.log('ok');", encoding="utf-8")

    secret_file = tmp_path / "secret.txt"
    secret_file.write_text("TOP_SECRET", encoding="utf-8")

    symlink_escape = static_dir / "escape.txt"
    symlink_escape.symlink_to(secret_file)
    return static_dir, secret_file


@pytest.mark.asyncio
async def test_spa_fallback_and_static_assets(tmp_path: Path):
    static_dir, _ = _make_spa_dir(tmp_path)
    spa_app = create_app(static_dir=static_dir)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=spa_app),
        base_url="http://localhost:8000",
    ) as client:
        for route in ("/", "/login", "/account", "/student/2026-W52", "/admin/reports"):
            resp = await client.get(route)
            assert resp.status_code == 200, route
            assert "text/html" in resp.headers["content-type"]
            assert resp.headers["cache-control"] == "no-cache"
            assert "<div id='root'>SPA</div>" in resp.text

        asset_resp = await client.get("/assets/app-123.js")
        assert asset_resp.status_code == 200
        assert "javascript" in asset_resp.headers["content-type"]
        assert "immutable" in asset_resp.headers["cache-control"]
        assert asset_resp.text == "console.log('ok');"

        missing_asset = await client.get("/assets/missing-999.js")
        assert missing_asset.status_code == 404
        assert missing_asset.json() == {"detail": "Not Found"}


@pytest.mark.asyncio
async def test_spa_rejects_path_traversal_and_symlink_escape(tmp_path: Path):
    static_dir, _ = _make_spa_dir(tmp_path)
    spa_app = create_app(static_dir=static_dir)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=spa_app),
        base_url="http://localhost:8000",
    ) as client:
        for bad_path in (
            "/%2e%2e/secret.txt",
            "/assets/%2e%2e/%2e%2e/secret.txt",
            "/assets/..%5C..%5Csecret.txt",
            "/escape.txt",
        ):
            resp = await client.get(bad_path)
            assert resp.status_code == 404, bad_path
            assert "TOP_SECRET" not in resp.text


@pytest.mark.asyncio
async def test_unknown_api_routes_always_return_json_404(tmp_path: Path):
    static_dir, _ = _make_spa_dir(tmp_path)
    spa_app = create_app(static_dir=static_dir)

    app_origin = get_settings().app_origin
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=spa_app),
        base_url=app_origin,
        headers={"Origin": app_origin},
    ) as client:
        for method, path in (
            ("GET", "/api"),
            ("GET", "/api/"),
            ("GET", "/api/v1/does-not-exist"),
            ("POST", "/api/v1/does-not-exist"),
        ):
            resp = await client.request(method, path)
            assert resp.status_code == 404, (method, path)
            assert resp.headers["content-type"].startswith("application/json")
            assert resp.json() == {"detail": "Not Found"}


@pytest.mark.asyncio
async def test_spa_not_mounted_when_index_missing(tmp_path: Path):
    empty_dir = tmp_path / "empty_static"
    empty_dir.mkdir()
    spa_app = create_app(static_dir=empty_dir)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=spa_app),
        base_url="http://localhost:8000",
    ) as client:
        resp = await client.get("/login")
        assert resp.status_code == 404
        api_resp = await client.get("/api/v1/does-not-exist")
        assert api_resp.status_code == 404
        assert api_resp.json() == {"detail": "Not Found"}
