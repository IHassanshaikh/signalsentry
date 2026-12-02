"""Reproducible CLI benchmark runner executing Experiments 1-4 and persisting results."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import RESEARCH_RESULTS_DIR, ensure_directories  # noqa: E402
from app.core.database import SessionLocal, init_db  # noqa: E402
from app.models.evaluation import Evaluation, EvaluationMetric  # noqa: E402
from app.services.evaluation import run_evaluation_experiment  # noqa: E402


def run_and_save_preset(
    preset: str,
    model_name: str = "random_forest",
    dataset_name: str = "auto",
    noise_type: str = "mixed",
    snr_db: float = 6.0,
    window_seconds: float = 5.0,
    seed: int = 42,
    save_db: bool = True,
) -> dict:
    cfg = {
        "experiment_name": f"Benchmark — {preset.replace('_', ' ').title()}",
        "preset_type": preset,
        "dataset_name": dataset_name,
        "records": [],
        "noise_type": noise_type,
        "noise_intensity_db": snr_db,
        "window_seconds": window_seconds,
        "model_name": model_name,
        "random_seed": seed,
    }
    res = run_evaluation_experiment(cfg)

    if save_db:
        with SessionLocal() as db:
            ev = Evaluation(
                experiment_name=cfg["experiment_name"],
                preset_type=preset,
                dataset_name=res["dataset_name"],
                dataset_version=res["dataset_version"],
                model_name=model_name,
                config_json=cfg,
                summary_json=res["summary"],
                random_seed=seed,
                duration_seconds=res["duration_seconds"],
                status="completed",
            )
            db.add(ev)
            db.flush()
            for m in res["metrics"]:
                db.add(
                    EvaluationMetric(
                        evaluation_id=ev.id,
                        metric_name=m["metric_name"],
                        metric_value=m["metric_value"],
                        class_name=m.get("class_name"),
                        slice_label=m.get("slice_label"),
                    )
                )
            db.commit()

    return {"config": cfg, **res}


def main() -> None:
    parser = argparse.ArgumentParser(description="Run SignalSentry reproducible evaluation benchmarks.")
    parser.add_argument(
        "--preset",
        default="all",
        choices=[
            "all",
            "clean_vs_noisy",
            "artifact_type",
            "noise_sensitivity",
            "rejection_tradeoff",
            "filtered_vs_unfiltered",
            "feature_ablation",
        ],
    )
    parser.add_argument("--dataset", default="auto", choices=["auto", "mitdb_nstdb", "calibrated_benchmark"])
    parser.add_argument("--model", default="random_forest", choices=["rule_based", "logistic_regression", "random_forest", "hist_gb"])
    parser.add_argument("--noise", default="mixed", choices=["mixed", "bw", "em", "ma", "hf", "powerline"])
    parser.add_argument("--snr", type=float, default=6.0)
    parser.add_argument("--window", type=float, default=5.0)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--no-db", action="store_true")
    args = parser.parse_args()

    ensure_directories()
    init_db()

    presets = (
        ["clean_vs_noisy", "artifact_type", "noise_sensitivity", "rejection_tradeoff", "feature_ablation"]
        if args.preset == "all"
        else [args.preset]
    )

    suite_out: dict = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "seed": args.seed,
        "results": {},
    }

    for p in presets:
        print(f"Running preset '{p}' (seed={args.seed}, dataset={args.dataset})...")
        out = run_and_save_preset(
            preset=p,
            model_name=args.model,
            dataset_name=args.dataset,
            noise_type=args.noise,
            snr_db=args.snr,
            window_seconds=args.window,
            seed=args.seed,
            save_db=not args.no_db,
        )
        suite_out["results"][p] = out
        print(f"  -> {p} completed in {out['duration_seconds']}s | primary: {out['summary'].get('primary_metrics')}")

    out_file = RESEARCH_RESULTS_DIR / f"benchmark_seed{args.seed}.json"
    out_file.write_text(json.dumps(suite_out, indent=2), encoding="utf-8")
    print(f"Saved benchmark suite JSON to {out_file}")


if __name__ == "__main__":
    main()
