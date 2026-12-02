from __future__ import annotations

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[3]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from app.main import app  # noqa: E402
from generate_demo_data import generate_all_demo_files  # noqa: E402


def test_full_analysis_and_evaluation_api_flow(tmp_path: Path) -> None:
    generate_all_demo_files(seed=42)

    with TestClient(app) as client:
        # 1. Health
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        # 2. Upload + Preview
        t = np.arange(0, 15, 1.0 / 250.0)
        sig = np.sin(2 * np.pi * 1.2 * t)
        csv_file = tmp_path / "api_test_ecg.csv"
        pd.DataFrame({"time_s": t, "ECG_II": sig}).to_csv(csv_file, index=False)

        with csv_file.open("rb") as f:
            up = client.post("/api/signals/upload", files={"file": ("api_test_ecg.csv", f, "text/csv")})
        assert up.status_code == 200
        up_json = up.json()
        assert up_json["inferred_sampling_rate"] == 250.0

        prev = client.post(
            "/api/signals/preview",
            json={"file_path": up_json["file_path"], "sampling_rate": 250.0},
        )
        assert prev.status_code == 200
        assert len(prev.json()["times"]) > 10

        # 3. Run demo mixed ECG synchronously & inspect results
        demo = client.post("/api/analyses/demo", params={"sample_name": "demo_mixed_ecg.csv", "run_sync": "true"})
        assert demo.status_code == 200
        a = demo.json()
        analysis_id = a["id"]
        assert a["status"] == "completed"
        assert 0.0 <= a["overall_score"] <= 100.0
        assert a["segment_count"] >= 5

        wf = client.get(f"/api/analyses/{analysis_id}/waveform", params={"max_points": 600, "include_filtered": "true"})
        assert wf.status_code == 200
        wf_json = wf.json()
        assert wf_json["returned_points"] <= 605
        assert wf_json["filtered"] is not None

        segs = client.get(f"/api/analyses/{analysis_id}/segments")
        assert segs.status_code == 200
        assert len(segs.json()) == a["segment_count"]

        arts = client.get(f"/api/analyses/{analysis_id}/artifacts")
        assert arts.status_code == 200
        assert len(arts.json()) >= 1

        # 4. Gate export + CSV/JSON/PDF exports
        gate = client.post(f"/api/analyses/{analysis_id}/gate-export", json={"mode": "clean_only", "use_filtered": False})
        assert gate.status_code == 200
        assert "time_s,amplitude,quality_status" in gate.text

        assert client.get(f"/api/exports/{analysis_id}/csv").status_code == 200
        assert client.get(f"/api/exports/{analysis_id}/json").status_code == 200
        pdf_res = client.get(f"/api/exports/{analysis_id}/pdf")
        assert pdf_res.status_code == 200
        assert pdf_res.content.startswith(b"%PDF")

        # 5. Reproducible evaluation & determinism check
        ev1 = client.post(
            "/api/evaluations/run",
            json={
                "experiment_name": "Repro Test 1",
                "preset_type": "clean_vs_noisy",
                "dataset_name": "calibrated_benchmark",
                "random_seed": 42,
            },
        )
        ev2 = client.post(
            "/api/evaluations/run",
            json={
                "experiment_name": "Repro Test 2",
                "preset_type": "clean_vs_noisy",
                "dataset_name": "calibrated_benchmark",
                "random_seed": 42,
            },
        )
        assert ev1.status_code == 200 and ev2.status_code == 200
        assert ev1.json()["summary_json"]["primary_metrics"] == ev2.json()["summary_json"]["primary_metrics"]

        # 6. Settings & cleanup
        assert client.get("/api/settings").status_code == 200
        assert client.delete(f"/api/analyses/{analysis_id}").status_code == 200
        assert client.delete(f"/api/evaluations/{ev1.json()['id']}").status_code == 200
        assert client.delete(f"/api/evaluations/{ev2.json()['id']}").status_code == 200
