"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Award,
  CheckCircle2,
  FlaskConical,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { BrandMark } from "@/components/ui/BrandMark";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";

const DETECTED_ARTIFACTS = [
  {
    title: "Baseline wander",
    summary: "Sub-0.55 Hz respiration & posture drift",
    tip: "Measured via Welch low-frequency spectral power (<0.55 Hz) and rolling median baseline excursion relative to QRS height.",
  },
  {
    title: "High-frequency noise",
    summary: "Broadband EMG & sensor noise (>40 Hz)",
    tip: "Quantified via power spectral density above 40 Hz and rapid polarity zero-crossing rate.",
  },
  {
    title: "Powerline interference",
    summary: "Narrowband 50 Hz / 60 Hz mains hum",
    tip: "Compares narrowband 50/60 Hz ±1.5 Hz spectral peaks against flanking bands when Nyquist >= 55 Hz.",
  },
  {
    title: "Clipping",
    summary: "ADC rail saturation & flat peaks",
    tip: "Flags consecutive samples pinned near global extrema with near-zero derivative.",
  },
  {
    title: "Flatline",
    summary: "Lead-off & signal dropout spans",
    tip: "Detects sub-windows where rolling amplitude variance collapses below sensor noise floor.",
  },
  {
    title: "Transient artifacts",
    summary: "Abrupt electrode-motion impulses",
    tip: "Localizes high-derivative amplitude spikes exceeding physiological QRS P97 envelopes.",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { user, signInAsJudge } = useAuth();
  const [launchingDemo, setLaunchingDemo] = useState(false);
  const [judgeLoading, setJudgeLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  const previewPath = useMemo(() => {
    const pts: string[] = [];
    const total = 420;
    for (let i = 0; i < total; i++) {
      const t = (i / total) * 12.0;
      const phase = t % 0.85;
      let y = 0;
      y += 0.1 * Math.exp(-Math.pow((phase - 0.18) / 0.03, 2));
      y -= 0.14 * Math.exp(-Math.pow((phase - 0.31) / 0.012, 2));
      y += 1.05 * Math.exp(-Math.pow((phase - 0.35) / 0.014, 2));
      y -= 0.22 * Math.exp(-Math.pow((phase - 0.39) / 0.014, 2));
      y += 0.24 * Math.exp(-Math.pow((phase - 0.56) / 0.05, 2));

      if (t >= 4.2 && t <= 7.8) {
        y += 0.48 * Math.sin(2 * Math.PI * 0.28 * (t - 4.2));
        y += 0.16 * Math.sin(2 * Math.PI * 19.0 * t) * Math.cos(2 * Math.PI * 7.0 * t);
      }

      const xPx = (i / (total - 1)) * 760;
      const yPx = 115 - y * 68;
      pts.push(`${i === 0 ? "M" : "L"}${xPx.toFixed(1)},${yPx.toFixed(1)}`);
    }
    return pts.join(" ");
  }, []);

  async function handleTrySample() {
    try {
      setLaunchingDemo(true);
      setDemoError(null);
      if (!user) {
        await signInAsJudge("Hackathon Judge");
      }
      const res = await api.runDemoAnalysis("demo_mixed_ecg.csv", true);
      router.push(`/app/analyses/${res.id}`);
    } catch (err) {
      setDemoError(
        err instanceof Error
          ? err.message
          : "Could not start sample analysis."
      );
      setLaunchingDemo(false);
    }
  }

  async function handleJudgeWorkspace() {
    try {
      setJudgeLoading(true);
      setDemoError(null);
      if (!user) {
        await signInAsJudge("Hackathon Judge");
      }
      router.push("/app");
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Judge sign-in failed.");
      setJudgeLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F8F6] text-[#1C2925]">
      <header className="border-b border-[#E5EAE6] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <BrandMark href="/" subtitle="Research Platform" />

          <nav aria-label="Primary navigation" className="flex items-center gap-2.5 text-xs font-medium">
            {user ? (
              <Link
                href="/app"
                className="rounded-xl bg-[#187C69] px-3.5 py-2 text-white transition hover:bg-[#136455]"
              >
                Open Workspace →
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-[#1C2925] transition hover:bg-[#F6F8F6]"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="hidden rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-[#1C2925] transition hover:bg-[#F6F8F6] sm:inline-flex"
                >
                  Sign up
                </Link>
                <Tooltip content="Instant passwordless evaluation login with sample ECG preloaded" side="bottom" align="right">
                  <button
                    type="button"
                    disabled={judgeLoading}
                    onClick={handleJudgeWorkspace}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-3.5 py-2 text-white transition hover:bg-[#136455] disabled:opacity-60"
                  >
                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{judgeLoading ? "Entering…" : "Judge Sign-In"}</span>
                  </button>
                </Tooltip>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-14">
        {/* Hero */}
        <section className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#CBE3D8] bg-[#E5F3ED] px-3 py-1 text-xs font-medium text-[#187C69]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Local-first · Zero cloud AI · Non-diagnostic</span>
            </div>

            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-[#1C2925] sm:text-5xl">
              Trust the signal.
              <br />
              Not the noise.
            </h1>
            <p className="mt-3.5 max-w-lg text-base text-[#55625B]">
              Before you trust the signal, test it. Detect, localize, and gate unreliable ECG
              segments before downstream analysis.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Tooltip content="Upload a CSV/TXT/WFDB signal or run a sample analysis" side="bottom">
                <Link
                  href="/app/analyze"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#187C69] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#136455]"
                >
                  <span>Analyze a signal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Tooltip>

              <Tooltip content="Run reproducible MIT-BIH + NSTDB benchmarks and ablations" side="bottom">
                <Link
                  href="/app/evaluations"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E5EAE6] bg-white px-5 py-2.5 text-sm font-medium text-[#1C2925] transition hover:bg-[#F6F8F6]"
                >
                  <FlaskConical className="h-4 w-4 text-[#187C69]" aria-hidden="true" />
                  <span>Explore evaluation</span>
                </Link>
              </Tooltip>

              <Tooltip content="Automatically signs in as Judge and runs a 45s multi-artifact sample ECG" side="bottom">
                <button
                  type="button"
                  disabled={launchingDemo}
                  onClick={handleTrySample}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE3D8] bg-[#E5F3ED] px-4 py-2.5 text-sm font-medium text-[#187C69] transition hover:bg-[#D5EDE4] disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{launchingDemo ? "Analyzing…" : "Try sample recording"}</span>
                </button>
              </Tooltip>
            </div>

            {demoError && (
              <p role="alert" className="mt-3 rounded-xl border border-[#F0C1C0] bg-[#FBECEB] px-3.5 py-2 text-xs text-[#9C3230]">
                {demoError}
              </p>
            )}
          </div>

          {/* Live demo preview card */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#E5EAE6] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAE6] pb-3.5">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#55625B]">
                      Live Preview · Sample ECG II
                    </span>
                    <HelpTip
                      label="About live preview"
                      text="Illustrative 12s strip showing clean P-QRS-T morphology alongside a flagged drift/noise window. Click Inspect sample for full backend telemetry."
                    />
                  </div>
                  <div className="mt-1 flex items-center gap-2.5">
                    <span className="font-mono text-2xl font-semibold tabular-nums text-[#1C2925]">
                      72 / 100
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F1D2AC] bg-[#FDF3E7] px-2.5 py-0.5 text-xs font-medium text-[#9A5B13]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D98A37]" />
                      Signal degraded
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={launchingDemo}
                  onClick={handleTrySample}
                  className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3 py-1.5 text-xs font-medium text-[#187C69] transition hover:border-[#187C69] hover:bg-[#E5F3ED]"
                >
                  Inspect sample →
                </button>
              </div>

              <div className="mt-4 overflow-hidden rounded-xl border border-[#E5EAE6] bg-white p-2">
                <svg
                  viewBox="0 0 760 210"
                  role="img"
                  aria-label="Sample ECG waveform preview with highlighted corrupted drift and noise region from 4.2 to 7.8 seconds"
                  className="w-full"
                >
                  <defs>
                    <pattern id="ecgGrid" width="38" height="35" patternUnits="userSpaceOnUse">
                      <path d="M 38 0 L 0 0 0 35" fill="none" stroke="#F0F4F1" strokeWidth="1" />
                    </pattern>
                  </defs>
                  <rect width="760" height="210" fill="url(#ecgGrid)" />
                  <rect
                    x="266"
                    y="6"
                    width="228"
                    height="198"
                    fill="rgba(217, 138, 55, 0.14)"
                    stroke="#D98A37"
                    strokeDasharray="4 3"
                    strokeWidth="1"
                    rx="4"
                  />
                  <text x="276" y="22" fontSize="11" fill="#9A5B13" fontWeight="600">
                    Corrupted region (4.2–7.8s)
                  </text>
                  <path
                    d={previewPath}
                    fill="none"
                    stroke="#1C2925"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-[#E6F4EF] py-2 text-[#1E7257]">
                  <span className="font-mono font-semibold">62%</span> Clean
                </div>
                <div className="rounded-xl bg-[#FDF3E7] py-2 text-[#9A5B13]">
                  <span className="font-mono font-semibold">23%</span> Degraded
                </div>
                <div className="rounded-xl bg-[#FBECEB] py-2 text-[#9C3230]">
                  <span className="font-mono font-semibold">15%</span> Unreliable
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works — clean, concise */}
        <section aria-labelledby="how-it-works-heading" className="mt-14">
          <div className="flex items-center gap-2">
            <h2 id="how-it-works-heading" className="text-lg font-semibold tracking-tight text-[#1C2925]">
              How it works
            </h2>
            <HelpTip
              label="Workflow details"
              text="Every stage executes locally in Python/FastAPI and persists results into SQLite."
            />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Upload",
                summary: "CSV, TXT, or WFDB (.hea+.dat)",
                tip: "Auto-detects channels and uniform sampling rate locally without uploading to external servers.",
                icon: Upload,
              },
              {
                step: "02",
                title: "Analyze",
                summary: "5s windows · 20 features · Rules + RF",
                tip: "Preprocesses a separate filtered copy while scoring raw signal integrity across 6 artifact families.",
                icon: SlidersHorizontal,
              },
              {
                step: "03",
                title: "Inspect",
                summary: "Interactive ECG + artifact timeline",
                tip: "Zoom, pan, toggle raw vs filtered traces, and inspect quantitative algorithmic evidence.",
                icon: Activity,
              },
              {
                step: "04",
                title: "Decide",
                summary: "Reliability gate & clean CSV export",
                tip: "Retain Clean (or Clean + Degraded) windows and exclude unreliable spans before downstream ML.",
                icon: CheckCircle2,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-[#E5EAE6] bg-white p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#187C69]">
                      {item.step}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <HelpTip label={`${item.title} info`} text={item.tip} />
                      <Icon className="h-4 w-4 text-[#55625B]" aria-hidden="true" />
                    </div>
                  </div>
                  <h3 className="mt-2.5 text-sm font-semibold text-[#1C2925]">{item.title}</h3>
                  <p className="mt-1 text-xs text-[#55625B]">{item.summary}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* What we detect — concise cards + detailed tooltips */}
        <section aria-labelledby="what-we-detect-heading" className="mt-12">
          <div className="flex items-center gap-2">
            <h2 id="what-we-detect-heading" className="text-lg font-semibold tracking-tight text-[#1C2925]">
              What we detect
            </h2>
            <HelpTip
              label="Artifact detection principles"
              text="Detectors inspect physical acquisition properties using spectral PSD ratios, rail saturation, rolling variance, and QRS template correlation."
            />
          </div>
          <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {DETECTED_ARTIFACTS.map((item) => (
              <div
                key={item.title}
                className="flex items-start justify-between gap-3 rounded-2xl border border-[#E5EAE6] bg-white p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#187C69]" />
                    <h3 className="text-sm font-semibold text-[#1C2925]">{item.title}</h3>
                  </div>
                  <p className="mt-1 text-xs text-[#55625B]">{item.summary}</p>
                </div>
                <HelpTip label={`${item.title} calculation`} text={item.tip} align="right" />
              </div>
            ))}
          </div>
        </section>

        {/* Research transparency — compact 4-column grid */}
        <section aria-labelledby="transparency-heading" className="mt-12 rounded-2xl border border-[#E5EAE6] bg-white p-6">
          <div className="flex items-center gap-2">
            <h2 id="transparency-heading" className="text-lg font-semibold tracking-tight text-[#1C2925]">
              Research transparency
            </h2>
            <HelpTip
              label="Scientific rigor"
              text="All reported numbers in the Evaluation Lab come from real held-out recording experiments executed by Python/scikit-learn."
            />
          </div>
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Evaluation dataset",
                color: "text-[#187C69]",
                brief: "PhysioNet MIT-BIH + NSTDB + calibrated benchmark",
                tip: "Uses recording-disjoint GroupShuffleSplit so segments from the same patient never leak between train and test.",
              },
              {
                label: "Methodology",
                color: "text-[#187C69]",
                brief: "Raw trace preserved · Rules + Random Forest",
                tip: "Filters run on a separate copy for beat extraction; physical artifact rules inspect raw samples directly.",
              },
              {
                label: "Metrics",
                color: "text-[#187C69]",
                brief: "Macro F1 · AUROC · FAR/FRR · Downstream QRS F1",
                tip: "Measures how quality-aware rejection improves downstream R-peak F1 and heart-rate error across 100%→50% coverage.",
              },
              {
                label: "Limitations",
                color: "text-[#9A5B13]",
                brief: "Engineering reliability gate · Non-diagnostic",
                tip: "Not a medical device. Severe clinical arrhythmias without noise can lower beat-consistency subscores.",
              },
            ].map((col) => (
              <div key={col.label}>
                <div className="flex items-center gap-1.5">
                  <h3 className={`text-xs font-semibold uppercase tracking-wider ${col.color}`}>
                    {col.label}
                  </h3>
                  <HelpTip label={`${col.label} details`} text={col.tip} />
                </div>
                <p className="mt-1.5 text-xs text-[#55625B]">{col.brief}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-10 border-t border-[#E5EAE6] bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#55625B] sm:px-6">
          <span>SignalSentry — Physiological Signal Quality & Reliability Analysis</span>
          <div className="flex items-center gap-5">
            <Link href="/app/reports" className="hover:text-[#187C69]">
              Documentation & Reports
            </Link>
            <Link href="/app/evaluations" className="hover:text-[#187C69]">
              Evaluation Lab
            </Link>
            <Link href="/app/datasets" className="hover:text-[#187C69]">
              Datasets
            </Link>
            <Link href="/login" className="hover:text-[#187C69]">
              Judge Sign-In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
