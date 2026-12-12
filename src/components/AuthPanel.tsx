import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ConfirmationResult, RecaptchaVerifier } from "firebase/auth";
import {
  confirmPhoneOtp,
  createRecaptchaVerifier,
  sendPhoneOtp,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from "../services/authService";

type AuthTab = "email" | "phone";

function formatAuthError(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code: unknown }).code);
    switch (code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Invalid email or password.";
      case "auth/email-already-in-use":
        return "An account with this email already exists.";
      case "auth/weak-password":
        return "Password should be at least 6 characters.";
      case "auth/popup-closed-by-user":
        return "Google sign-in popup was closed before completing.";
      case "auth/unauthorized-domain":
        return "This domain is not authorized in Firebase Auth settings.";
      case "auth/operation-not-allowed":
        return "This sign-in provider is not enabled yet in Firebase Console.";
      case "auth/invalid-phone-number":
        return "Enter a valid phone number in E.164 format (e.g., +15551234567).";
      case "auth/invalid-verification-code":
        return "The verification code is invalid. Please try again.";
      default:
        break;
    }
  }
  return error instanceof Error ? error.message : "Authentication failed.";
}

export function AuthPanel() {
  const [tab, setTab] = useState<AuthTab>("email");
  const [isSignUp, setIsSignUp] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [confirmationResult, setConfirmationResult] =
    useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    return () => {
      recaptchaRef.current?.clear();
      recaptchaRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (tab !== "phone" && recaptchaRef.current) {
      recaptchaRef.current.clear();
      recaptchaRef.current = null;
      setConfirmationResult(null);
    }
  }, [tab]);

  async function handleEmailSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      if (isSignUp) {
        await signUpWithEmail(email.trim(), password, displayName);
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = createRecaptchaVerifier("recaptcha-container");
      }
      const result = await sendPhoneOtp(
        phoneNumber.trim(),
        recaptchaRef.current
      );
      setConfirmationResult(result);
      setStatusMessage("Verification code sent via SMS.");
    } catch (err) {
      recaptchaRef.current?.clear();
      recaptchaRef.current = null;
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOtp(event: FormEvent) {
    event.preventDefault();
    if (!confirmationResult) return;
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      await confirmPhoneOtp(confirmationResult, otpCode.trim());
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-card">
      <div className="auth-header">
        <h1>Five Whys Workshop</h1>
        <p>Sign in to create and save root-cause analyses in Cloud Firestore.</p>
      </div>

      <button
        type="button"
        className="btn btn-google"
        onClick={handleGoogleSignIn}
        disabled={busy}
      >
        Continue with Google
      </button>

      <div className="divider">
        <span>or</span>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "email"}
          className={`tab ${tab === "email" ? "active" : ""}`}
          onClick={() => {
            setTab("email");
            setError(null);
            setStatusMessage(null);
          }}
        >
          Email &amp; Password
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "phone"}
          className={`tab ${tab === "phone" ? "active" : ""}`}
          onClick={() => {
            setTab("phone");
            setError(null);
            setStatusMessage(null);
          }}
        >
          Phone SMS
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {statusMessage && <div className="alert alert-info">{statusMessage}</div>}

      {tab === "email" ? (
        <form onSubmit={handleEmailSubmit} className="stack">
          {isSignUp && (
            <label className="field">
              <span>Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Jane Doe"
                maxLength={100}
              />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Working..." : isSignUp ? "Create Account" : "Sign In"}
          </button>
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setIsSignUp((prev) => !prev);
              setError(null);
            }}
          >
            {isSignUp
              ? "Already have an account? Sign in"
              : "Need an account? Create one"}
          </button>
        </form>
      ) : (
        <div className="stack">
          {!confirmationResult ? (
            <form onSubmit={handleSendOtp} className="stack">
              <label className="field">
                <span>Phone Number (E.164 format)</span>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+15551234567"
                />
              </label>
              <div id="recaptcha-container" />
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Sending SMS..." : "Send Verification Code"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirmOtp} className="stack">
              <label className="field">
                <span>6-Digit Verification Code</span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  maxLength={10}
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Verifying..." : "Verify & Sign In"}
              </button>
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  setConfirmationResult(null);
                  setOtpCode("");
                  setStatusMessage(null);
                }}
              >
                Use a different phone number
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
