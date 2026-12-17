from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"

    hindsight_api_key: str = ""
    hindsight_base_url: str = "https://api.hindsight.vectorize.io"
    hindsight_bank_id: str = "resonance-incidents"

    database_url: str = f"sqlite:///{BASE_DIR / 'resonance.db'}"

    app_host: str = "0.0.0.0"
    app_port: int = 8000
    cors_origins: str = "*"

    @property
    def has_groq_key(self) -> bool:
        return bool(self.groq_api_key and self.groq_api_key.strip())

    @property
    def has_hindsight_key(self) -> bool:
        return bool(self.hindsight_api_key and self.hindsight_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
