import { useState, type FormEvent } from "react";
import { Building2, LogIn, Mail, Sparkles } from "lucide-react";
import {
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from "../services/authService";

interface CompanyAuthGateProps {
  onLoadSampleDemo: () => Promise<void>;
  loadingSample: boolean;
  onOpenRoomLobby: () => void;
}

export function CompanyAuthGate({
  onLoadSampleDemo,
  loadingSample,
  onOpenRoomLobby,
}: CompanyAuthGateProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogle() {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Google Sign-In failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isSignUp) {
        await signUpWithEmail(email.trim(), password, displayName.trim());
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Email authentication failed."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
          <Building2 className="h-3.5 w-3.5" />
          Company Process System · 5 Whys Workshop
        </span>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Map Living Processes. Fix What Breaks.
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
          Sign in with your work email to anchor your{" "}
          <strong>Company Main Line</strong>, build repeatable processes with
          parallel workstreams, invite collaborators from any domain, and run
          5-Whys workshops whenever a process drifts.
        </p>
      </div>

      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGoogle()}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
        >
          <LogIn className="h-4 w-4 text-sky-600" />
          Continue with Google
        </button>

        <div className="my-4 flex items-center gap-3 text-xs font-semibold uppercase text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          or email &amp; password
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3">
          {isSignUp && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Full Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Chris Terrell"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@processdebt.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Mail className="h-4 w-4" />
            {busy
              ? "Signing in..."
              : isSignUp
                ? "Create Account"
                : "Sign In with Email"}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsSignUp((prev) => !prev);
              setError(null);
            }}
            className="w-full text-center text-xs font-semibold text-sky-700 hover:underline"
          >
            {isSignUp
              ? "Already have an account? Sign in"
              : "Need an account? Create one with Email & Password"}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4 text-center">
          <p className="mb-2 text-[11px] font-medium text-slate-400">
            Or explore without signing in
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => void onLoadSampleDemo()}
              disabled={loadingSample}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loadingSample ? "Loading..." : "3-Week Workshop Demo"}
            </button>
            <button
              type="button"
              onClick={onOpenRoomLobby}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Join Workshop by Room Code
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
