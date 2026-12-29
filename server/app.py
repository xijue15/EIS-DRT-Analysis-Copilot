"""Flask application factory for EIS-DRT Analysis Copilot."""

from __future__ import annotations

import os

from flask import Flask
from flask_cors import CORS

from .routes import api_bp


def create_app() -> Flask:
    app = Flask(__name__)
    origins_raw = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://localhost:8080",
    )
    allowed_origins = [o.strip() for o in origins_raw.split(",") if o.strip()]
    CORS(app, origins=allowed_origins)
    app.register_blueprint(api_bp)
    return app
