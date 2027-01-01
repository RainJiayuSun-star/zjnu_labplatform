import asyncio
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from app.models import User
from app.services.auth import allow_password_change_only_if_forced
from app.services.events import event_hub, format_sse_event

router = APIRouter(tags=["events"])

_KEEPALIVE_SECONDS = 25.0


@router.get("/api/v1/events/stream")
async def stream_events(
    request: Request,
    _: User = Depends(allow_password_change_only_if_forced),
) -> StreamingResponse:
    async def event_generator() -> AsyncIterator[str]:
        queue = event_hub.subscribe()
        try:
            yield ": connected\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=_KEEPALIVE_SECONDS)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                yield format_sse_event(payload)
        finally:
            event_hub.unsubscribe(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
