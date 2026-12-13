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
    GAS_MAIL_URL: str = ""  # Google Apps Script web app (Gmail ang magpapadala)
    GAS_MAIL_SECRET: str = ""
    BREVO_API_KEY: str = ""  # HTTP email (gumagana sa Render free; naka-block doon ang SMTP ports)
    MAIL_FROM_NAME: str = "CCDI Account Portal"
    EMAIL_LOGO_URL: str = ""  # walang laman = {FRONTEND_URL}/images/ccdilogo.png

    # Automatic na paalala sa due date (email + notification sa student)
    REMINDERS_ENABLED: bool = True
    REMINDER_DAYS_BEFORE: int = 3          # ilang araw bago ang due date magsisimula ang paalala
    REMINDER_OVERDUE_REPEAT_DAYS: int = 7  # ulit ng paalala kapag lagpas na sa due date
    REMINDER_HOUR: int = 8                 # oras (Asia/Manila) na puwede nang magpadala
    REMINDER_INTERVAL_MINUTES: int = 60    # gaano kadalas titingin ang background job

    # Payment instructions na makikita ng student sa Make Payment page (lagyan ng totoong detalye sa .env)
    BANK_NAME: str = ""
    BANK_ACCOUNT_NAME: str = ""
    BANK_ACCOUNT_NUMBER: str = ""
    GCASH_NAME: str = ""
    GCASH_NUMBER: str = ""

    # PayMongo (sa .env lang ilagay)
    PAYMONGO_SECRET_KEY: str = ""
    PAYMONGO_WEBHOOK_SECRET: str = ""


settings = Settings()