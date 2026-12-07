from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    DATABASE_URL: str
    SECRET_KEY: str
    ACCESS_TOKEN_MINUTES: int = 60
    CORS_ORIGINS: str = "http://localhost:4200"

    # Forgot password / email
    FRONTEND_URL: str = "http://localhost:4200"
    RESET_TOKEN_MINUTES: int = 60
    SMTP_HOST: str = ""  # walang laman = dev mode (ipi-print ang email sa terminal ng backend)
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""

    # Payment instructions na makikita ng student sa Make Payment page (lagyan ng totoong detalye sa .env)
    BANK_NAME: str = ""
    BANK_ACCOUNT_NAME: str = ""
    BANK_ACCOUNT_NUMBER: str = ""
    GCASH_NAME: str = ""
    GCASH_NUMBER: str = ""


settings = Settings()