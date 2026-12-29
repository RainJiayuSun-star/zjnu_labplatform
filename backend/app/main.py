from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response

from app.config import get_settings
from app.database import dispose_engine
from app.routers.admin_reports import router as admin_reports_router
from app.routers.admin_users import router as admin_users_router
from app.routers.auth import router as auth_router
from app.routers.directions import router as directions_router
from app.routers.health import router as health_router
from app.routers.me import router as me_router
from app.routers.projects import router as projects_router
from app.services.auth import SESSION_COOKIE_NAME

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


def create_app() -> FastAPI:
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
    application.include_router(me_router)
    application.include_router(admin_reports_router)

    @application.api_route(
        "/api/{full_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
        include_in_schema=False,
    )
    async def api_not_found(full_path: str) -> None:
        raise HTTPException(status_code=404, detail="Not Found")

    return application


app = create_app()
