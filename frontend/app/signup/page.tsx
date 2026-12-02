"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Award, Building2, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { BrandMark } from "@/components/ui/BrandMark";
import { HelpTip } from "@/components/ui/Tooltip";

export default function SignupPage() {
  const router = useRouter();
  const { user, signup, signInAsJudge } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [role, setRole] = useState<"researcher" | "judge">("researcher");
  const [password, setPassword] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [judgeBusy, setJudgeBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      router.replace("/app");
    }
  }, [user, router]);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPass) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setSubmitting(true);
      await signup({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        organization: organization.trim() || undefined,
        role,
      });
      router.push("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJudgeDirect() {
    setError(null);
    try {
      setJudgeBusy(true);
      await signInAsJudge(fullName.trim() || undefined);
      router.push("/app");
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
          href="/login"
          className="text-xs font-medium text-[#187C69] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187C69] rounded"
        >
          Sign in →
        </Link>
      </div>

      <main id="main-content" className="mx-auto my-8 w-full max-w-md space-y-5">
        {/* One-Click Judge Option */}
        <section
          aria-labelledby="judge-signup-heading"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#B9E2D4] bg-[#E5F3ED] px-4 py-3.5"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Award className="h-4 w-4 shrink-0 text-[#187C69]" aria-hidden="true" />
              <h2 id="judge-signup-heading" className="text-xs font-semibold text-[#1C2925]">
                Hackathon Judge?
              </h2>
              <HelpTip
                label="Judge instant access info"
                text="One-click access creates an evaluation session immediately with sample data ready—no form required."
              />
            </div>
            <p className="mt-0.5 text-[11px] text-[#384A43]">
              Enter directly without filling out registration.
            </p>
          </div>
          <button
            type="button"
            disabled={judgeBusy || submitting}
            onClick={handleJudgeDirect}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#187C69] px-3.5 text-xs font-semibold text-white transition hover:bg-[#136455] disabled:opacity-60"
          >
            <span>{judgeBusy ? "Opening…" : "Direct Judge Sign-In"}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </section>

        {/* Registration Form */}
        <section
          aria-labelledby="signup-heading"
          className="rounded-2xl border border-[#E5EAE6] bg-white p-6"
        >
          <h1 id="signup-heading" className="text-xl font-semibold tracking-tight text-[#1C2925]">
            Create local account
          </h1>
          <p className="mt-1 text-xs text-[#55625B]">
            Credentials are stored locally in SQLite only.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-[#F0C1C0] bg-[#FBECEB] px-3.5 py-2.5 text-xs text-[#9C3230]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSignup} className="mt-5 space-y-3.5" noValidate>
            <div>
              <label htmlFor="signup-name" className="mb-1 block text-xs font-medium text-[#1C2925]">
                Full name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Hassan Ali"
                  className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white pl-9 pr-3 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className="mb-1 block text-xs font-medium text-[#1C2925]">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white pl-9 pr-3 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-org" className="mb-1 block text-xs font-medium text-[#1C2925]">
                  Lab / Org <span className="text-[#55625B]">(optional)</span>
                </label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
                  <input
                    id="signup-org"
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="BioEng Lab"
                    className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white pl-8 pr-3 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1">
                  <label htmlFor="signup-role" className="text-xs font-medium text-[#1C2925]">
                    Role
                  </label>
                  <HelpTip
                    label="Account role info"
                    text="Both Researcher and Judge accounts have full workspace access; Judge accounts display an evaluation badge."
                  />
                </div>
                <select
                  id="signup-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as "researcher" | "judge")}
                  className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs text-[#1C2925] focus:border-[#187C69] focus:outline-none"
                >
                  <option value="researcher">Researcher</option>
                  <option value="judge">Judge</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="signup-password" className="mb-1 block text-xs font-medium text-[#1C2925]">
                Password <span className="text-[#55625B]">(min. 6 characters)</span>
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
                <input
                  id="signup-password"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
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

            <div>
              <label htmlFor="signup-confirm" className="mb-1 block text-xs font-medium text-[#1C2925]">
                Confirm password
              </label>
              <input
                id="signup-confirm"
                type={showPass ? "text" : "password"}
                autoComplete="new-password"
                required
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="Re-enter password"
                className="h-10 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || judgeBusy}
              className="mt-1 flex h-10 w-full items-center justify-center rounded-xl bg-[#1C2925] text-xs font-semibold text-white transition hover:bg-[#2A3C36] disabled:opacity-60"
            >
              {submitting ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-[#55625B]">
            Already registered?{" "}
            <Link href="/login" className="font-semibold text-[#187C69] hover:underline">
              Sign in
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
