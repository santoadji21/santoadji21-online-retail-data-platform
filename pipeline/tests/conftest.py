import os
from pathlib import Path


def _load_dotenv() -> None:
    """Muat .env di root repo untuk tes lokal (tidak menimpa env yang sudah ada)."""
    path = Path(__file__).resolve().parents[2] / ".env"
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


_load_dotenv()
# Tes tidak boleh mengirim alert sungguhan walau .env berisi token (run_all kini mengirim alert).
# Tes yang butuh kanal tertentu menimpanya lewat monkeypatch.setenv.
os.environ["ALERT_CHANNEL"] = "none"
