import io
import os
from pathlib import Path
import re
import uuid

from fastapi import UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import get_settings

MAX_AVATAR_BYTES = 2 * 1024 * 1024  # 2 MB
MAX_AVATAR_PIXELS = 16_000_000
MAX_AVATAR_DIMENSION = 8192
AVATAR_SIZE = (256, 256)
ALLOWED_AVATAR_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
AVATAR_URL_PREFIX = "/api/v1/avatars/"
AVATAR_FILENAME_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$"
)
_READ_CHUNK_SIZE = 64 * 1024


class AvatarTooLargeError(ValueError):
    pass


class InvalidAvatarError(ValueError):
    pass


def _avatar_dir() -> Path:
    return Path(get_settings().avatar_dir).resolve()


def process_avatar_bytes(raw: bytes) -> bytes:
    if len(raw) > MAX_AVATAR_BYTES:
        raise AvatarTooLargeError("Avatar exceeds maximum size of 2 MB")
    if not raw:
        raise InvalidAvatarError("Empty avatar upload")

    try:
        with Image.open(io.BytesIO(raw)) as img:
            if img.format not in ALLOWED_AVATAR_FORMATS:
                raise InvalidAvatarError("Only JPEG, PNG, and WebP images are allowed")
            if (
                img.width <= 0
                or img.height <= 0
                or img.width * img.height > MAX_AVATAR_PIXELS
                or max(img.width, img.height) > MAX_AVATAR_DIMENSION
            ):
                raise InvalidAvatarError("Image dimensions exceed maximum allowed limits")
            img.load()
            transposed = ImageOps.exif_transpose(img)
            mode = "RGBA" if transposed.mode in {"RGBA", "LA", "PA"} or (
                transposed.mode == "P" and "transparency" in transposed.info
            ) else "RGB"
            converted = transposed.convert(mode)
            fitted = ImageOps.fit(converted, AVATAR_SIZE, method=Image.Resampling.LANCZOS)
            fitted.info.clear()
            out = io.BytesIO()
            fitted.save(out, format="WEBP", quality=88)
            return out.getvalue()
    except (AvatarTooLargeError, InvalidAvatarError):
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError) as exc:
        raise InvalidAvatarError("Invalid or unsupported image file") from exc


async def save_avatar_upload(upload: UploadFile) -> tuple[str, str, Path]:
    buf = bytearray()
    while True:
        chunk = await upload.read(_READ_CHUNK_SIZE)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > MAX_AVATAR_BYTES:
            raise AvatarTooLargeError("Avatar exceeds maximum size of 2 MB")

    webp_bytes = process_avatar_bytes(bytes(buf))
    directory = _avatar_dir()
    directory.mkdir(parents=True, exist_ok=True)

    filename = f"{uuid.uuid4()}.webp"
    dest_path = directory / filename
    tmp_path = directory / f".{filename}.tmp"
    try:
        tmp_path.write_bytes(webp_bytes)
        os.replace(tmp_path, dest_path)
    finally:
        tmp_path.unlink(missing_ok=True)

    return filename, f"{AVATAR_URL_PREFIX}{filename}", dest_path


def resolve_avatar_path(filename: str) -> Path | None:
    if not AVATAR_FILENAME_RE.fullmatch(filename):
        return None
    directory = _avatar_dir()
    candidate = (directory / filename).resolve()
    if candidate.parent != directory:
        return None
    return candidate


def delete_avatar_by_url(avatar_url: str | None) -> None:
    if not avatar_url or not avatar_url.startswith(AVATAR_URL_PREFIX):
        return
    filename = avatar_url.removeprefix(AVATAR_URL_PREFIX)
    path = resolve_avatar_path(filename)
    if path is not None:
        path.unlink(missing_ok=True)
