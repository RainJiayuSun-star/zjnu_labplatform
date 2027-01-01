from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
import mimetypes
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response

from app.config import get_settings
from app.database import dispose_engine
from app.routers.admin_reflections import router as admin_reflections_router
from app.routers.admin_reports import router as admin_reports_router
from app.routers.admin_users import router as admin_users_router
from app.routers.auth import router as auth_router
from app.routers.directions import router as directions_router
from app.routers.events import router as events_router
from app.routers.health import router as health_router
from app.routers.me import router as me_router
from app.routers.me_reflections import router as me_reflections_router
from app.routers.projects import router as projects_router
from app.services.auth import SESSION_COOKIE_NAME

mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("application/javascript", ".js")

_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def _normalize_origin(raw: str) -> str | None:
    parsed = urlsplit(raw.strip())
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    await dispose_engine()


def _mount_spa(application: FastAPI, static_dir: str | Path) -> None:
    base_dir = Path(static_dir).resolve()
    index_file = (base_dir / "index.html").resolve()
    if not index_file.is_relative_to(base_dir) or not index_file.is_file():
        return

    @application.api_route(
        "/{full_path:path}",
        methods=["GET", "HEAD"],
        include_in_schema=False,
    )
    async def serve_spa(full_path: str) -> Response:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")

        if "\x00" in full_path or "\\" in full_path:
            raise HTTPException(status_code=404, detail="Not Found")

        if full_path:
            rel_path = Path(full_path)
            if rel_path.is_absolute() or ".." in rel_path.parts:
                raise HTTPException(status_code=404, detail="Not Found")

            candidate = (base_dir / rel_path).resolve()
            if not candidate.is_relative_to(base_dir):
                raise HTTPException(status_code=404, detail="Not Found")

            if candidate.is_file():
                cache_control = (
                    "public, max-age=31536000, immutable"
                    if full_path.startswith("assets/")
                    else "no-cache"
                )
                return FileResponse(candidate, headers={"Cache-Control": cache_control})

            if full_path.startswith("assets/"):
                raise HTTPException(status_code=404, detail="Not Found")

        return FileResponse(
            index_file,
            media_type="text/html",
            headers={"Cache-Control": "no-cache"},
        )


def create_app(static_dir: str | Path | None = None) -> FastAPI:
    application = FastAPI(
        title="ZJNU Lab Platform API",
        version="0.1.0",
        lifespan=lifespan,
    )

    @application.middleware("http")
    async def csrf_origin_check(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        if request.url.path.startswith("/api/") and request.method not in _SAFE_METHODS:
            sec_fetch_site = request.headers.get("sec-fetch-site")
            if sec_fetch_site is not None and sec_fetch_site.strip().lower() == "cross-site":
                return JSONResponse(
                    status_code=403,
                    content={"detail": "CSRF origin mismatch"},
                )

            origin_header = request.headers.get("origin")
            source_origin = (
                origin_header if origin_header is not None else request.headers.get("referer")
            )
            if source_origin is not None:
                expected_origin = _normalize_origin(get_settings().app_origin)
                if expected_origin is None or _normalize_origin(source_origin) != expected_origin:
                    return JSONResponse(
                        status_code=403,
                        content={"detail": "CSRF origin mismatch"},
                    )
            elif SESSION_COOKIE_NAME in request.cookies:
                return JSONResponse(
                    status_code=403,
                    content={"detail": "CSRF origin required"},
                )
        return await call_next(request)

    application.include_router(health_router)
    application.include_router(auth_router)
    application.include_router(admin_users_router)
    application.include_router(projects_router)
    application.include_router(directions_router)
    application.include_router(events_router)
    application.include_router(me_router)
    application.include_router(me_reflections_router)
    application.include_router(admin_reports_router)
    application.include_router(admin_reflections_router)

    @application.api_route(
        "/api/{full_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
        include_in_schema=False,
    )
    async def api_not_found(full_path: str) -> None:
        raise HTTPException(status_code=404, detail="Not Found")

    resolved_static_dir = static_dir if static_dir is not None else get_settings().static_dir
    if resolved_static_dir:
        _mount_spa(application, resolved_static_dir)

    return application


app = create_app()
