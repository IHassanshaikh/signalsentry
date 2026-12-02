"""Download curated MIT-BIH Arrhythmia (mitdb) and Noise Stress Test (nstdb) records locally."""
from __future__ import annotations

import argparse
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.datasets import CURATED_MITDB_RECORDS, CURATED_NSTDB_RECORDS, download_physionet_subset  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Download MIT-BIH and NSTDB subsets from PhysioNet.")
    parser.add_argument("--mitdb-records", nargs="*", default=CURATED_MITDB_RECORDS[:6])
    parser.add_argument("--nstdb-records", nargs="*", default=CURATED_NSTDB_RECORDS)
    parser.add_argument("--skip-mitdb", action="store_true")
    parser.add_argument("--skip-nstdb", action="store_true")
    args = parser.parse_args()

    if not args.skip_mitdb:
        print(f"Downloading MIT-BIH records {args.mitdb_records}...")
        res_m = download_physionet_subset("mitdb", records=args.mitdb_records)
        print("MIT-BIH ready:", res_m)

    if not args.skip_nstdb:
        print(f"Downloading NSTDB noise records {args.nstdb_records}...")
        res_n = download_physionet_subset("nstdb", records=args.nstdb_records)
        print("NSTDB ready:", res_n)


if __name__ == "__main__":
    main()
