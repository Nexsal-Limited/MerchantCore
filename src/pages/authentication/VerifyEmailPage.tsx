import { useState, useRef, useEffect, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import { verifyEmail, resendVerification } from "@/account/authentication/auth";

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: "54px",
  padding: "0 16px",
  border: "1px solid var(--border-input)",
  borderRadius: "12px",
  fontSize: "22px",
  fontWeight: 650,
  letterSpacing: "0.55em",
  textAlign: "center",
  outline: "none",
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
  boxSizing: "border-box",
};

const primaryButtonStyle: React.CSSProperties = {
  width: "100%",
  minHeight: "48px",
  background: "var(--bg-nav-active)",
  color: "var(--text-on-dark)",
  fontSize: "14px",
  fontWeight: 650,
  borderRadius: "12px",
  border: "none",
  cursor: "pointer",
  transition: "opacity .2s ease, transform .2s ease",
};

const secondaryButtonStyle: React.CSSProperties = {
  background: "transparent",
  color: "var(--text-primary)",
  border: "none",
  cursor: "pointer",
  fontSize: "13px",
  fontWeight: 600,
  padding: "8px",
};

function extractSeconds(detail: string): number | null {
  const match = detail.match(/(\d+)\s*seconds?/i);
  return match ? Number.parseInt(match[1], 10) : null;
}

export default function VerifyEmailPage() {
  const emailRef = useRef<HTMLInputElement>(null);
  const otpRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(60);
  const [verified, setVerified] = useState(false);
  const navigate = useNavigate();
  const pendingEmail = sessionStorage.getItem("pending_verify_email");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const resolveEmail = (): string | null => {
    const enteredEmail = emailRef.current?.value.trim() ?? "";
    if (!enteredEmail) {
      setError("Enter the email address you used to create your account.");
      return null;
    }
    if (pendingEmail && enteredEmail.toLowerCase() !== pendingEmail.toLowerCase()) {
      setError("This must match the email address used during registration.");
      return null;
    }
    return enteredEmail;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setError("");

    const enteredEmail = resolveEmail();
    const otp = otpRef.current?.value.trim() ?? "";
    if (!enteredEmail) return;
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the six-digit verification code from your email.");
      return;
    }

    setLoading(true);
    try {
      const { data, response } = await verifyEmail(enteredEmail, otp);
      if (!response.ok) {
        setError(data.detail || "We couldn't verify that code. Please try again.");
        return;
      }

      sessionStorage.removeItem("pending_verify_email");
      setMessage(data.message || "Your email address has been verified.");
      setVerified(true);
      window.setTimeout(() => navigate("/", { replace: true }), 2500);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setMessage("");
    setError("");
    const enteredEmail = resolveEmail();
    if (!enteredEmail) return;

    setResending(true);
    try {
      const { data, response } = await resendVerification(enteredEmail);
      if (response.ok) {
        setCooldown(60);
        setMessage(data.message || "A new verification code has been sent.");
        return;
      }

      const detail = data.detail || "We couldn't resend the verification code.";
      const seconds = extractSeconds(detail);
      if (seconds !== null) setCooldown(seconds);
      setError(detail);
    } catch {
      setError("We couldn't reach the server. Please try again in a moment.");
    } finally {
      setResending(false);
    }
  };

  return (
    <main style={{
      width: "100%",
      maxWidth: "480px",
      margin: "0 auto",
      padding: "clamp(22px, 5vw, 36px)",
      background: "var(--bg-surface)",
      border: "1px solid var(--border-default)",
      borderRadius: "20px",
      boxShadow: "0 18px 50px rgba(15, 35, 75, .09)",
      boxSizing: "border-box",
    }}>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: "22px" }}>
        <div style={{
          width: "62px",
          height: "62px",
          display: "grid",
          placeItems: "center",
          borderRadius: "18px",
          color: "var(--bg-nav-active)",
          background: "var(--bg-tertiary)",
          border: "1px solid var(--border-default)",
        }}>
          {verified ? <CheckCircle2 size={30} /> : <Mail size={30} />}
        </div>
      </div>

      <div style={{ textAlign: "center", marginBottom: "28px" }}>
        <div style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "6px 10px",
          borderRadius: "999px",
          background: "var(--bg-tertiary)",
          color: "var(--text-muted)",
          fontSize: "11px",
          fontWeight: 700,
          letterSpacing: ".08em",
          textTransform: "uppercase",
          marginBottom: "14px",
        }}>
          <ShieldCheck size={13} /> Account security
        </div>
        <h1 style={{ fontSize: "25px", lineHeight: 1.2, fontWeight: 750, color: "var(--text-primary)", margin: 0 }}>
          {verified ? "Email verified" : "Confirm your email"}
        </h1>
        <p style={{ fontSize: "14px", lineHeight: 1.65, color: "var(--text-muted)", margin: "10px 0 0" }}>
          {verified
            ? "Your Merchant Core account is ready. You can continue to sign in."
            : "We've sent a six-digit security code to your inbox. Enter it below to activate your account."}
        </p>
        {!verified && pendingEmail && (
          <p style={{ fontSize: "14px", fontWeight: 650, color: "var(--text-primary)", margin: "12px 0 0", overflowWrap: "anywhere" }}>
            {pendingEmail}
          </p>
        )}
      </div>

      {verified ? (
        <div style={{ textAlign: "center" }}>
          <div role="status" style={{
            padding: "14px 16px",
            borderRadius: "12px",
            background: "var(--bg-success)",
            border: "1px solid var(--border-success)",
            color: "var(--text-success)",
            fontSize: "13px",
            lineHeight: 1.5,
          }}>
            {message}
          </div>
          <p style={{ margin: "20px 0 0", color: "var(--text-muted)", fontSize: "13px" }}>
            Taking you to sign in…{" "}
            <Link to="/" style={{ color: "var(--text-primary)", fontWeight: 700, textDecoration: "none" }}>Continue now</Link>
          </p>
        </div>
      ) : (
        <>
          {message && (
            <div role="status" style={{
              marginBottom: "18px",
              padding: "12px 14px",
              background: "var(--bg-success)",
              border: "1px solid var(--border-success)",
              borderRadius: "12px",
              color: "var(--text-success)",
              fontSize: "13px",
              lineHeight: 1.5,
            }}>
              {message}
            </div>
          )}
          {error && (
            <div role="alert" style={{
              marginBottom: "18px",
              padding: "12px 14px",
              background: "var(--bg-danger)",
              border: "1px solid var(--border-danger)",
              borderRadius: "12px",
              color: "var(--text-danger)",
              fontSize: "13px",
              lineHeight: 1.5,
            }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: "18px" }}>
              <label htmlFor="verification-email" style={{
                display: "block",
                fontSize: "12px",
                fontWeight: 700,
                color: "var(--text-label)",
                marginBottom: "8px",
              }}>Email address</label>
              <input
                id="verification-email"
                ref={emailRef}
                type="email"
                defaultValue={pendingEmail ?? ""}
                readOnly={Boolean(pendingEmail)}
                autoComplete="email"
                required
                placeholder="you@example.com"
                style={{
                  ...inputStyle,
                  height: "46px",
                  textAlign: "left",
                  letterSpacing: "normal",
                  fontSize: "14px",
                  fontWeight: 500,
                  background: pendingEmail ? "var(--bg-tertiary)" : "var(--bg-surface)",
                  cursor: pendingEmail ? "not-allowed" : "text",
                }}
              />
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label htmlFor="verification-code" style={{
                display: "block",
                fontSize: "12px",
                fontWeight: 700,
                color: "var(--text-label)",
                marginBottom: "8px",
              }}>Six-digit verification code</label>
              <input
                id="verification-code"
                ref={otpRef}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="••••••"
                aria-describedby="verification-hint"
                style={inputStyle}
                onChange={(event) => {
                  event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 6);
                }}
              />
              <p id="verification-hint" style={{ margin: "8px 0 0", color: "var(--text-muted)", fontSize: "12px" }}>
                The code is valid for 15 minutes.
              </p>
            </div>

            <button type="submit" style={{ ...primaryButtonStyle, opacity: loading ? .65 : 1 }} disabled={loading || resending}>
              {loading ? "Verifying your email…" : "Verify email"}
            </button>
          </form>

          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            marginTop: "18px",
            paddingTop: "16px",
            borderTop: "1px solid var(--border-default)",
          }}>
            <Link to="/" style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              color: "var(--text-muted)",
              textDecoration: "none",
              fontSize: "13px",
              fontWeight: 600,
            }}>
              <ArrowLeft size={15} /> Back to sign in
            </Link>
            <button
              type="button"
              style={{ ...secondaryButtonStyle, opacity: cooldown > 0 || resending || loading ? .55 : 1 }}
              disabled={cooldown > 0 || resending || loading}
              onClick={handleResend}
            >
              {resending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
