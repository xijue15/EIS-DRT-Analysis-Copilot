"""WSGI and local CLI entrypoint for EIS-DRT Analysis Copilot backend."""

from __future__ import annotations

import os

from server.app import create_app

app = create_app()

if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "0").lower() in ("1", "true", "yes")
    port = int(os.getenv("PORT", "4999"))
    app.run(host="0.0.0.0", port=port, debug=debug_mode)
