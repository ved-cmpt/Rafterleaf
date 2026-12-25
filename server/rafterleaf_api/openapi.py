"""Write server/openapi.json: python -m rafterleaf_api.openapi"""

import json

from .app import SERVER_DIR, create_app
from .config import Settings

FILE = SERVER_DIR / "openapi.json"


def render() -> str:
    return json.dumps(create_app(Settings()).openapi(), indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    FILE.write_text(render(), "utf-8", newline="\n")
    print(f"Wrote {FILE.name}")
