"""Stage 0: download the NASA PCoE Li-ion battery .mat files from the mirror in src/config.py.

NOTE: This module was missing from the uploaded project and was re-implemented from its documented interface
(`download_nasa_dataset()`; `python -m src.data_download`). It only downloads real files. If a file cannot be fetched
it fails loudly; it never fabricates data.

Usage:
    python -m src.data_download
"""

from __future__ import annotations

import sys
import urllib.error
import urllib.request
from pathlib import Path

from src.config import NASA_BATTERY_FILES, NASA_MIRROR_BASE_URL, RAW_NASA_DIR

MIN_VALID_BYTES = 10_000  # real NASA .mat files are hundreds of KB to several MB
TIMEOUT_S = 60


def _fetch(url: str, dest: Path) -> None:
    tmp = dest.with_suffix(".part")
    req = urllib.request.Request(url, headers={"User-Agent": "BatteryLens-pipeline/1.0"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp, open(tmp, "wb") as out:  # noqa: S310 (fixed https mirror)
        while chunk := resp.read(1 << 16):
            out.write(chunk)
    if tmp.stat().st_size < MIN_VALID_BYTES:
        tmp.unlink(missing_ok=True)
        raise ValueError(f"{url} returned only {tmp.stat().st_size if tmp.exists() else 0} bytes; not a valid .mat file")
    tmp.replace(dest)


def download_nasa_dataset(raw_dir: Path = RAW_NASA_DIR, base_url: str = NASA_MIRROR_BASE_URL) -> list[Path]:
    """Download every missing battery file. Returns the paths present afterwards; raises if any are unavailable."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    failed: list[str] = []
    for name in NASA_BATTERY_FILES:
        dest = raw_dir / name
        if dest.exists() and dest.stat().st_size >= MIN_VALID_BYTES:
            continue
        url = f"{base_url.rstrip('/')}/{name}"
        try:
            print(f"Downloading {url}")
            _fetch(url, dest)
        except (urllib.error.URLError, OSError, ValueError) as exc:
            print(f"[ERROR] {name}: {exc}", file=sys.stderr)
            failed.append(name)
    if failed:
        raise RuntimeError(
            f"Could not download {len(failed)} of {len(NASA_BATTERY_FILES)} NASA files: {', '.join(failed)}. "
            f"Download the NASA PCoE 'Battery Data Set' manually and place the B*.mat files in {raw_dir}, "
            "then run `python run_pipeline.py --skip-download`."
        )
    return sorted(raw_dir.glob("B*.mat"))


def main() -> int:
    try:
        files = download_nasa_dataset()
    except RuntimeError as exc:
        print(f"\n{exc}", file=sys.stderr)
        return 1
    print(f"{len(files)} NASA .mat files available in {RAW_NASA_DIR}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
