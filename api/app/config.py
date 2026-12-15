from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "dev"
    database_url: str = "sqlite:///./dev.db"
    supabase_url: str = ""
    supabase_jwt_secret: str = ""
    cors_origins: str = "http://localhost:5173"
    demo_auth: bool = False  # Never enable in prod

    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@example.com"

    storage_backend: str = "local"  # "local" | "supabase"
    supabase_service_key: str = ""  # secret key, server only, never in the frontend
    supabase_bucket: str = "uploads"


settings = Settings()