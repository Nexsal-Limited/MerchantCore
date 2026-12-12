import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Authcontext } from "@/context/auth_context";
import AlertDialog from "../../components/layout/alert_dialog";
import { api } from "@/lib/api";
import { useContext } from "react";

const inputStyle: React.CSSProperties = {
  width: '100%',
  height: '48px',
  padding: '0 14px',
  border: '1px solid var(--border-input)',
  borderRadius: '12px',
  fontSize: '16px',
  outline: 'none',
  background: 'var(--bg-surface)',
  color: 'var(--text-primary)',
  boxSizing: 'border-box',
}

const fieldStyle: React.CSSProperties = {
  marginBottom: '18px',
}

const buttonStyle: React.CSSProperties = {
  width: '100%',
  height: '48px',
  background: 'var(--bg-nav-active)',
  color: 'var(--text-on-dark)',
  fontSize: '14px',
  fontWeight: 650,
  borderRadius: '12px',
  border: 'none',
  cursor: 'pointer',
}

const cardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '440px',
  background: 'var(--bg-surface)',
  borderRadius: '18px',
  border: '1px solid var(--border-default)',
  padding: 'clamp(22px, 5vw, 32px)',
  boxShadow: '0 18px 50px rgba(15, 35, 75, .08)',
}

const navStyle: React.CSSProperties = {
  padding: '6px',
  borderRadius: '6rem',
  background: 'var(--bg-surface)',
  border: '1px solid var(--border-default)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '4px',
  marginBottom: '24px',
}

type Mode = 'login' | 'register' | 'verify'

interface PendingRegistration {
  orgName: string
  email: string
  password: string
}

export default function OrganisationAuth() {
  const { orgLogin } = useContext(Authcontext)
  const [mode, setMode] = useState<Mode>('login')
  const [pending, setPending] = useState<PendingRegistration | null>(null)
  const [alertInfo, setAlert] = useState({ message: '', type: '' })
  const [isAlert, setIsAlert] = useState('none')
  const [isLoading, setIsLoading] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectTo = searchParams.get('redirect')

  const orgNameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const businessEmailRef = useRef<HTMLInputElement>(null)
  const superNameRef = useRef<HTMLInputElement>(null)
  const superUsernameRef = useRef<HTMLInputElement>(null)
  const superEmailRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)
  const otpRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = window.setTimeout(() => setResendCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [resendCooldown])

  const showAlert = (message: string, type: string) => {
    setIsAlert('flex')
    setAlert({ message, type })
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setIsLoading(true)
      await orgLogin(orgNameRef.current!.value, emailRef.current!.value, passwordRef.current!.value)
      setIsLoading(false)
      showAlert('Login Successful', 'success')
      setTimeout(() => navigate(redirectTo ? decodeURIComponent(redirectTo) : '/home/dashboard', { replace: true }), 1500)
    } catch (err) {
      setIsLoading(false)
      const msg = (err as Error).message || 'Organisation login failed'
      if (msg.toLowerCase().includes('not been verified')) {
        setPending({
          orgName: orgNameRef.current!.value.trim(),
          email: emailRef.current!.value.trim(),
          password: passwordRef.current!.value,
        })
        setMode('verify')
        showAlert('Organisation not verified. Enter the code sent to your email.', 'invalid')
      } else {
        showAlert(msg, 'invalid')
      }
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    const password = passwordRef.current!.value
    if (password.length < 8) {
      showAlert('Password must be at least 8 characters', 'invalid')
      return
    }
    if (password !== confirmRef.current!.value) {
      showAlert('Passwords do not match', 'invalid')
      return
    }
    try {
      setIsLoading(true)
      const email = superEmailRef.current!.value.trim()
      await api.org.register({
        orgName: orgNameRef.current!.value,
        businessEmail: businessEmailRef.current!.value,
        superAdminName: superNameRef.current!.value,
        superAdminUsername: superUsernameRef.current!.value,
        superAdminEmail: email,
        password,
      })
      setIsLoading(false)
      setPending({ orgName: orgNameRef.current!.value.trim(), email, password })
      setMode('verify')
      showAlert('A verification code has been sent to the administrator email registered for this business account.', 'success')
    } catch (err) {
      setIsLoading(false)
      showAlert((err as Error).message || 'Registration failed', 'invalid')
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pending) return
    const otp = otpRef.current!.value.trim()
    if (!otp) {
      showAlert('Enter the verification code from your email', 'invalid')
      return
    }
    try {
      setIsLoading(true)
      await api.org.verifyEmail(pending.email, otp)
      await orgLogin(pending.orgName, pending.email, pending.password)
      setIsLoading(false)
      showAlert('Organisation verified successfully', 'success')
      setTimeout(() => navigate(redirectTo ? decodeURIComponent(redirectTo) : '/home/dashboard', { replace: true }), 1500)
    } catch (err) {
      setIsLoading(false)
      showAlert((err as Error).message || 'Verification failed', 'invalid')
    }
  }

  const handleResend = async () => {
    if (!pending || resendCooldown > 0 || isResending) return
    try {
      setIsResending(true)
      await api.org.resendVerification(pending.email)
      setResendCooldown(60)
      showAlert('A new verification code has been sent to the administrator email address shown below.', 'success')
    } catch (err) {
      showAlert((err as Error).message || 'Failed to resend the code', 'invalid')
    } finally {
      setIsResending(false)
    }
  }

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center',  }}>
      <AlertDialog alert={{ message: alertInfo.message, type: alertInfo.type }} display={isAlert} setdisplay={setIsAlert} />

      {mode !== 'verify' && (
        <nav style={navStyle}>
          <button
            onClick={() => setMode('login')}
            style={{
              display: 'flex', justifyContent: 'center', alignItems: 'center', border: 'none', borderRadius: '2rem',
              padding: '8px 40px', color: mode === 'login' ? 'var(--bg-surface)' : 'var(--text-muted)',
              background: mode === 'login' ? 'var(--bg-nav-active)' : 'transparent', cursor: 'pointer', fontWeight: 500,
              transition: 'background .3s ease',
            }}
          >
            Login
          </button>
          <button
            onClick={() => setMode('register')}
            style={{
              display: 'flex', justifyContent: 'center', alignItems: 'center', border: 'none', borderRadius: '2rem',
              padding: '8px 40px', color: mode === 'register' ? 'var(--bg-surface)' : 'var(--text-muted)',
              background: mode === 'register' ? 'var(--bg-nav-active)' : 'transparent', cursor: 'pointer', fontWeight: 500,
              transition: 'background .3s ease',
            }}
          >
            Register
          </button>
        </nav>
      )}

      <div style={cardStyle}>
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <h2 style={{ fontSize: '22px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
            Organisation {mode === 'login' ? 'Login' : mode === 'verify' ? 'Verification' : 'Registration'}
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginTop: '6px', marginBottom: 0 }}>
            {mode === 'login'
              ? 'Sign in with your organisation workspace'
              : mode === 'verify'
                ? 'Confirm the administrator email to activate this business account.'
                : 'Set up your business workspace'}
          </p>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLogin}>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Organisation name</label>
              <input ref={orgNameRef} style={inputStyle} placeholder="e.g. Acme Foods" required />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Email or username</label>
              <input ref={emailRef} style={inputStyle} placeholder="Email Address" required type="email" />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Password</label>
              <input ref={passwordRef} style={inputStyle} placeholder="Password" type="password" required />
            </div>
            <button type="submit" style={{ ...buttonStyle, opacity: isLoading ? 0.5 : 1 }} disabled={isLoading}>
              {isLoading ? 'Validating...' : 'Submit'}
            </button>
          </form>
        ) : mode === 'verify' ? (
          <form onSubmit={handleVerify}>
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
              padding: '14px',
              marginBottom: '22px',
              borderRadius: '12px',
              border: '1px solid var(--border-default)',
              background: 'var(--bg-tertiary)',
            }}>
              <div style={{
                width: '38px',
                height: '38px',
                flexShrink: 0,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '11px',
                color: 'var(--bg-nav-active)',
                background: 'var(--bg-surface)',
              }}>
                <span aria-hidden="true" style={{ fontSize: '19px' }}>✉</span>
              </div>
              <div>
                <p style={{ margin: 0, color: 'var(--text-primary)', fontSize: '13px', fontWeight: 650 }}>Verification code sent to the administrator email</p>
                <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '12px', lineHeight: 1.5 }}>
                  We sent a verification code to the administrator email address registered with this business account:
                </p>
                <p style={{ margin: '7px 0 0', color: 'var(--text-primary)', fontSize: '13px', fontWeight: 700, overflowWrap: 'anywhere' }}>
                  {pending?.email ?? 'Administrator email'}
                </p>
                <p style={{ margin: '5px 0 0', color: 'var(--text-muted)', fontSize: '11px' }}>The code expires in 15 minutes.</p>
              </div>
            </div>
            <div style={fieldStyle}>
              <label htmlFor="org-verification-code" style={{ display: 'block', fontSize: '12px', fontWeight: 650, color: 'var(--text-label)', marginBottom: '8px' }}>Six-digit verification code</label>
              <input
                id="org-verification-code"
                ref={otpRef}
                style={{ ...inputStyle, height: '54px', textAlign: 'center', letterSpacing: '0.55em', fontSize: '22px', fontWeight: 700 }}
                placeholder="••••••"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                onChange={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, '').slice(0, 6) }}
              />
            </div>
            <button type="submit" style={{ ...buttonStyle, height: '48px', borderRadius: '12px', opacity: isLoading ? 0.5 : 1 }} disabled={isLoading || isResending}>
              {isLoading ? 'Verifying your organisation…' : 'Verify & continue'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '18px', paddingTop: '14px', borderTop: '1px solid var(--border-default)' }}>
              <button
                type="button"
                onClick={() => setMode('register')}
                style={{ fontSize: '12px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: '8px 0' }}
              >
                Back to registration
              </button>
              <button
                type="button"
                onClick={handleResend}
                disabled={resendCooldown > 0 || isResending || isLoading}
                style={{ fontSize: '12px', fontWeight: 650, color: 'var(--text-primary)', background: 'none', border: 'none', cursor: resendCooldown > 0 || isResending ? 'not-allowed' : 'pointer', opacity: resendCooldown > 0 || isResending ? .55 : 1, padding: '8px 0' }}
              >
                {isResending ? 'Sending…' : resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister}>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Organisation name</label>
              <input ref={orgNameRef} style={inputStyle} placeholder="e.g. Acme Foods" required />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Business email</label>
              <input ref={businessEmailRef} style={inputStyle} placeholder="business@company.com" required type="email" />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Super admin full name</label>
              <input ref={superNameRef} style={inputStyle} placeholder="Full name" required />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Super admin username</label>
              <input ref={superUsernameRef} style={inputStyle} placeholder="Username" required />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Super admin email</label>
              <input ref={superEmailRef} style={inputStyle} placeholder="you@company.com" required type="email" />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Password</label>
              <input ref={passwordRef} style={inputStyle} placeholder="Min 8 characters" type="password" required />
            </div>
            <div style={fieldStyle}>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Confirm password</label>
              <input ref={confirmRef} style={inputStyle} placeholder="Re-enter password" type="password" required />
            </div>
            <button type="submit" style={{ ...buttonStyle, opacity: isLoading ? 0.5 : 1 }} disabled={isLoading}>
              {isLoading ? 'Creating workspace...' : 'Create organisation'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
