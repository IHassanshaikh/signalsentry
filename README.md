<div align="center">
  <img src="frontend/public/logo.png" alt="SignalSentry Logo" width="84" height="84" />
  <h1>SignalSentry</h1>
  <p><strong>Before you trust the signal, test it.</strong></p>
  <p>
    A local-first physiological signal quality &amp; reliability platform that detects, localizes,
    quantifies, and gates unreliable ECG segments before downstream analysis.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Python-3.12%2B-187C69?style=flat-square&logo=python&logoColor=white" alt="Python" />
    <img src="https://img.shields.io/badge/FastAPI-0.115%2B-187C69?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/Next.js-15-1C2925?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
    <img src="https://img.shields.io/badge/SQLite-Local--First-1C2925?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/License-MIT-278A6A?style=flat-square" alt="License MIT" />
    <img src="https://img.shields.io/badge/Scope-Non--Diagnostic%20Research-D98A37?style=flat-square" alt="Non-Diagnostic" />
  </p>

  <p>
    <a href="#-architecture--pipeline">Architecture</a> ·
    <a href="#-what-signalsentry-detects">Artifact Detectors</a> ·
    <a href="#-real-mit-bih--nstdb-benchmarks">Benchmarks</a> ·
    <a href="#-interface-gallery">UI Gallery</a> ·
    <a href="#-quick-start">Quick Start</a> ·
    <a href="#-limitations--attributions">Limitations</a>
  </p>

  <img src="media/thumbnail_3x2.png" alt="SignalSentry Overview Cover" width="820" />
</div>

> [!IMPORTANT]
> **Research & Engineering Notice (Non-Diagnostic)**
> SignalSentry evaluates physical signal acquisition quality and artifact contamination only. It does **not** diagnose cardiac disease, interpret clinical arrhythmias, or replace clinician judgment.

---

## Why SignalSentry?

Health AI pipelines and automated ECG analytics often fail silently when fed corrupted recordings. A 10-second burst of electrode motion, baseline drift, or ADC rail clipping can corrupt downstream R-peak detection and heart-rate estimates without raising any warning.

**SignalSentry** acts as an inspectable **software reliability gate**:
1. **Zero external APIs or cloud AI** — runs 100% locally with SQLite persistence (`data/signalsentry.db`) and local waveform storage.
2. **Non-destructive signal handling** — preserves the original raw waveform separately from the bandpass-filtered copy.
3. **Algorithmic transparency** — explains every flagged interval with measured spectral, amplitude, and beat-consistency evidence rather than black-box scores.
4. **Judge-friendly access** — includes one-click **Judge Sign-In** alongside local researcher accounts.

---

## 🧭 Architecture & Pipeline

```mermaid
flowchart LR
    A["ECG File\n(.csv / .txt / WFDB)"] --> B["1. Read & Validate\n(Infer fs, sanitize NaNs)"]
    B --> C["2. Preprocess Copy\n(Detrend + 0.5–40 Hz + Notch)"]
    C --> D["3. Sliding Windows\n(5.0s window, 50% overlap)"]
    D --> E["4. Extract 20 Features\n(Amplitude · Spectral · Beat)"]
    E --> F["5. 6 Artifact Detectors\n+ Local Random Forest"]
    F --> G["6. Score & 0.5s Bins\n(Clean / Degraded / Unreliable)"]
    G --> H["7. Downstream Gate\n(Clean CSV + 10-Section PDF)"]
```

<details>
<summary><strong>Click to inspect the Repository Structure</strong></summary>

```text
signalsentry/
├── frontend/                   # Next.js 15 App Router + TypeScript + Tailwind + Recharts
│   ├── app/
│   │   ├── page.tsx            # Public landing page + interactive ECG preview
│   │   ├── login/ & signup/    # Local SQLite auth + one-click Judge Sign-In
│   │   └── app/                # Protected workspace (Overview, Analyze, Results, History,
│   │                           # Compare, Datasets, Evaluations, Reports, Settings)
│   └── components/signals/     # High-DPI Canvas ECGWaveform, SegmentTimeline, ReliabilityGate
├── backend/
│   └── app/
│       ├── api/                # FastAPI REST + SSE stage-progress endpoints
│       ├── models/             # SQLAlchemy ORM (Analysis, Segment, Artifact, Evaluation, User)
│       ├── services/           # Ingestion, DSP, Features, Rules, RF Model, Evaluation, Export
│       └── tests/              # pytest suite (15 tests)
├── data/datasets/sample_ecg/   # Built-in CSV, TXT, and WFDB sample fixtures
├── research/results/           # Reproducible JSON benchmark outputs
├── media/                      # 3:2 Devpost thumbnail & UI screenshots
└── scripts/                    # generate_demo_data.py, download_dataset.py, run_benchmark.py
```

</details>

---

## 🔬 What SignalSentry Detects

Every 5-second window is scored across **20 features** (Amplitude, Welch PSD Frequency, and Beat Consistency) and evaluated by **6 explicit rule-based detectors** blended with a calibrated local `RandomForestClassifier`:

| Artifact Class | Primary Physical Signal | Documented Trigger / Evidence |
| :--- | :--- | :--- |
| **Baseline wander** | `< 0.55 Hz` respiration / posture drift | Low-frequency PSD ratio `>= 0.28` or median baseline swing `>= 0.45x` QRS height |
| **High-frequency noise** | `> 40 Hz` broadband EMG / thermal noise | High-frequency PSD ratio `>= 0.16` or elevated zero-crossing rate |
| **Powerline interference** | `50 Hz` or `60 Hz` mains hum | Narrowband line-to-flank PSD ratio `>= 3.2x` (evaluated when `fs >= 110 Hz`) |
| **Clipping** | ADC rail saturation | Consecutive samples pinned near global extrema with near-zero slope |
| **Flatline** | Lead-off / sensor dropout | Rolling `0.25s` sub-window variance collapse across `>= 10%` of window |
| **Transient artifacts** | Abrupt electrode-motion impulses | Amplitude or derivative spikes exceeding `2.0x` physiological `P97` QRS envelope |

Segment scores (`80–100` **Clean**, `50–79` **Degraded**, `0–49` **Unreliable**) are projected onto non-overlapping `0.5s` timeline bins so Clean / Degraded / Unreliable percentages always sum to `100%`.

---

## 📊 Real MIT-BIH + NSTDB Benchmarks

All reported metrics below were generated directly by `scripts/run_benchmark.py --preset all --dataset mitdb_nstdb --seed 42` using local PhysioNet **MIT-BIH Arrhythmia** (`100`, `101`, `103`, `115`, `118`, `119`) and **Noise Stress Test** (`bw`, `em`, `ma`) records under strict recording-disjoint `GroupShuffleSplit` (`142` train / `64` held-out test windows; zero segment leakage; see [benchmark_seed42.json](research/results/benchmark_seed42.json)):

### 1. Clean vs. Noisy Classification

| Model | Accuracy | Macro F1 | AUROC | False Acceptance (FAR) | False Rejection (FRR) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression** | **0.9219** | **0.9219** | **0.9873** | 0.0938 | **0.0625** |
| **Random Forest** | 0.7031 | 0.6744 | 0.9541 | **0.0000** | 0.5938 |
| **Hist Gradient Boosting** | 0.6719 | 0.6470 | 0.8877 | 0.0625 | 0.5938 |
| **Rule-Based Baseline** | 0.5000 | 0.3333 | 0.7646 | 0.0000 | 1.0000 |

### 2. Quality Gate Trade-Off (Coverage vs. Downstream QRS Accuracy)

Ranking held-out MIT-BIH + NSTDB segments by SignalSentry's quality score and gating out unreliable intervals measurably improves downstream R-peak detection and heart-rate accuracy:

| Retained Coverage | Clean Purity | Downstream R-Peak F1 | Heart Rate MAE |
| :---: | :---: | :---: | :---: |
| **100%** (No Gate) | 0.5000 | 0.9521 | 3.62 bpm |
| **90%** | 0.5517 | 0.9792 | 1.85 bpm |
| **75%** | 0.6667 | 0.9892 | 0.90 bpm |
| **50%** (Selective) | **0.8125** | **0.9945** (`+0.0424`) | **0.08 bpm** (`-3.54 bpm`) |

### 3. Feature Group Ablation (Random Forest)

| Variant | Features | Macro F1 | AUROC | FAR |
| :--- | :---: | :---: | :---: | :---: |
| **Full Model** | 20 | **0.6744** | **0.9541** | **0.0000** |
| Without Frequency Features | 14 | 0.6699 | 0.7568 | 0.2500 |
| Without Amplitude Features | 11 | 0.6744 | 0.8984 | 0.0000 |
| Without Beat Features | 15 | 0.3816 (`-0.2928`) | 0.9180 | 0.0625 |

---

## 🖼️ Interface Gallery

<table>
  <tr>
    <td width="50%">
      <img src="media/gallery_01_landing.png" alt="Landing Page & Live Preview" />
      <p align="center"><sub><strong>Landing Page</strong> — Clinical light theme, live ECG preview, and one-click Judge Sign-In</sub></p>
    </td>
    <td width="50%">
      <img src="media/gallery_05_analyze_upload.png" alt="Analyze Upload Workflow" />
      <p align="center"><sub><strong>New Analysis</strong> — Drag-and-drop CSV/TXT/WFDB upload with built-in sample fixtures</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="media/gallery_03_evaluations.png" alt="Analysis History" />
      <p align="center"><sub><strong>Analysis History</strong> — Searchable SQLite library with score, clean/rejected split, and exports</sub></p>
    </td>
    <td width="50%">
      <img src="media/gallery_04_evaluations.png" alt="10-Section Research Report" />
      <p align="center"><sub><strong>Research Reports</strong> — Structured 10-section report preview with CSV, JSON, and PDF downloads</sub></p>
    </td>
  </tr>
</table>

---

## ⚡ Quick Start

### 1. Start the Backend (FastAPI + Python)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
python ..\scripts\generate_demo_data.py
uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** and click **Judge Sign-In** (or **Try sample recording**) to enter immediately, or upload [demo_judge_ecg.csv](demo_judge_ecg.csv) on `/app/analyze`.

<details>
<summary><strong>Reproducible CLI Scripts, Tests &amp; API Reference</strong></summary>

```powershell
# Download curated PhysioNet MIT-BIH (mitdb) + NSTDB (nstdb) records locally
python scripts\download_dataset.py

# Reproduce all 5 benchmark presets with deterministic seed=42
python scripts\run_benchmark.py --preset all --dataset mitdb_nstdb --seed 42

# Run backend unit & integration test suite (15 tests)
cd backend
.\.venv\Scripts\pytest.exe -v
```

**Core API Routes (`http://localhost:8000/api`)**:
- `POST /auth/signup`, `POST /auth/login`, `POST /auth/judge`, `GET /auth/me`, `POST /auth/logout`
- `POST /signals/upload`, `POST /signals/preview`
- `POST /analyses`, `POST /analyses/demo`, `GET /analyses`, `GET /analyses/{id}`, `GET /analyses/{id}/events` (SSE), `GET /analyses/{id}/waveform` (min-max downsampled), `GET /analyses/{id}/segments`, `GET /analyses/{id}/artifacts`, `POST /analyses/{id}/gate-export`, `POST /analyses/compare`, `DELETE /analyses/{id}`
- `GET /datasets`, `POST /datasets/{key}/download`, `GET /datasets/{key}/records/{record}/preview`, `POST /datasets/{key}/records/{record}/analyze`
- `POST /evaluations/run`, `GET /evaluations`, `GET /evaluations/{id}`, `POST /evaluations/compare`
- `GET /exports/{id}/{csv|json|pdf}`, `GET /exports/evaluations/{id}/{csv|json|pdf}`

</details>

---

## ⚠️ Limitations & Attributions

1. **Non-Diagnostic Scope**: SignalSentry is a software reliability gate for physiological time-series pipelines; it does not diagnose pathology.
2. **Engineering Thresholds**: Default cutoffs (`Clean >= 80`, `Degraded >= 50`) are calibrated engineering baselines requiring validation on target hardware before clinical deployment.
3. **Arrhythmia Sensitivity**: Genuine severe arrhythmias without recording noise can lower beat-template correlation subscores even with intact electrode contact.
4. **Powerline Nyquist**: `50/60 Hz` interference detection requires a sampling frequency `>= 110 Hz`.

**Dataset Attributions**:
- **MIT-BIH Arrhythmia Database** (`mitdb`): Moody GB, Mark RG. *The impact of the MIT-BIH Arrhythmia Database.* IEEE Eng in Med and Biol 20(3):45–50 (2001). PhysioNet (ODC-BY 1.0).
- **MIT-BIH Noise Stress Test Database** (`nstdb`): Moody GB, Muldrow WE, Mark RG. *A noise stress test for arrhythmia detectors.* Computers in Cardiology 11:381–384 (1984). PhysioNet (ODC-BY 1.0).

## License

MIT License — see [LICENSE](LICENSE).
