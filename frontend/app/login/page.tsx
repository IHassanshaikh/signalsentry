"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Award, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { BrandMark } from "@/components/ui/BrandMark";
import { HelpTip } from "@/components/ui/Tooltip";
import { LoadingState } from "@/components/ui/States";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/app";
  const { user, login, signInAsJudge } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [judgeName, setJudgeName] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [judgeBusy, setJudgeBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      router.replace(nextUrl);
    }
  }, [user, nextUrl, router]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter both your email address and password.");
      return;
    }
    try {
      setSubmitting(true);
      await login(email.trim(), password);
      router.push(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJudgeAccess() {
    setError(null);
    try {
      setJudgeBusy(true);
      await signInAsJudge(judgeName.trim() || undefined);
      router.push(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Judge sign-in failed.");
      setJudgeBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F6F8F6] px-4 py-8">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <BrandMark href="/" subtitle="Research Platform" />
        <Link
          href="/signup"
          className="text-xs font-medium text-[#187C69] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187C69] rounded"
        >
          Create account →
        </Link>
      </div>

      <main id="main-content" className="mx-auto my-8 w-full max-w-md space-y-5">
        {/* Direct Judge Access */}
        <section
          aria-labelledby="judge-access-heading"
          className="rounded-2xl border border-[#B9E2D4] bg-[#E5F3ED] p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#187C69]" aria-hidden="true" />
              <h2 id="judge-access-heading" className="text-sm font-semibold text-[#1C2925]">
                Judge Quick Sign-In
              </h2>
            </div>
            <HelpTip
              label="About judge quick sign-in"
              text="Creates a local evaluation session immediately without a password and preloads a sample ECG recording if your workspace is empty."
              align="right"
            />
          </div>
          <p className="mt-1 text-xs text-[#384A43]">
            Skip registration and inspect the workspace right away.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="judge-name-input" className="sr-only">
              Optional judge name
            </label>
            <input
              id="judge-name-input"
              type="text"
              value={judgeName}
              onChange={(e) => setJudgeName(e.target.value)}
              placeholder="Judge name (optional)"
              className="h-9 flex-1 rounded-xl border border-[#B9E2D4] bg-white px-3 text-xs text-[#1C2925] placeholder:text-[#55625B]"
            />
            <button
              type="button"
              disabled={judgeBusy || submitting}
              onClick={handleJudgeAccess}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#187C69] px-4 text-xs font-semibold text-white transition hover:bg-[#136455] disabled:opacity-60"
            >
              <span>{judgeBusy ? "Entering…" : "Sign in as Judge"}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Standard Researcher Sign-In */}
        <section
          aria-labelledby="login-heading"
          className="rounded-2xl border border-[#E5EAE6] bg-white p-6"
        >
          <h1 id="login-heading" className="text-xl font-semibold tracking-tight text-[#1C2925]">
            Sign in to workspace
          </h1>
          <p className="mt-1 text-xs text-[#55625B]">
            Local SQLite accounts · Zero data leaves your machine.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-[#F0C1C0] bg-[#FBECEB] px-3.5 py-2.5 text-xs text-[#9C3230]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-[#1C2925]">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="researcher@lab.org"
                  className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white pl-9 pr-3 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-[#1C2925]">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
                <input
                  id="login-password"
                  type={showPass ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white pl-9 pr-10 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#55625B] hover:text-[#1C2925]"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || judgeBusy}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1C2925] text-xs font-semibold text-white transition hover:bg-[#2A3C36] disabled:opacity-60"
            >
              <span>{submitting ? "Signing in…" : "Sign in"}</span>
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#55625B]">
            New to SignalSentry?{" "}
            <Link href="/signup" className="font-semibold text-[#187C69] hover:underline">
              Create a local account
            </Link>
          </p>
        </section>
      </main>

      <footer className="text-center text-[11px] text-[#55625B]">
        SignalSentry · Local physiological signal reliability engine · Non-diagnostic
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F8F6] p-6">
          <LoadingState label="Loading sign-in…" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
