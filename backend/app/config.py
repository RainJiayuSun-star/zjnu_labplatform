from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = (
        "postgresql+asyncpg://labplatform:labplatform_dev_password@127.0.0.1:5432/labplatform"
    )
    test_database_url: str = (
        "postgresql+asyncpg://labplatform:labplatform_dev_password@127.0.0.1:5432/labplatform_test"
    )
    app_origin: str = "http://localhost:5173"
    cookie_secure: bool = False
    forwarded_allow_ips: str = "172.28.0.0/24"
    avatar_dir: str = "./data/avatars"
    static_dir: str | None = None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
