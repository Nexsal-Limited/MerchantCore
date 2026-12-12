import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import AlertDialog from "../../components/layout/alert_dialog";
import { register } from "@/account/authentication/auth";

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

export default function SigninPage() {

    const email = useRef<HTMLInputElement>(null);
    const username = useRef<HTMLInputElement>(null);
    const fullname = useRef<HTMLInputElement>(null);
    const password = useRef<HTMLInputElement>(null);
    const form = useRef<HTMLFormElement>(null);
    const [alertInfo, setAlert] = useState({ message: '', type: '' });
    const [isAlert, setIsAlert] = useState('none');
    const [isLoading, setIsLoading] = useState(false);
    const navigate = useNavigate();

    const handleAuthentication = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();

        try {

            setIsLoading(true);
            const { data, response } = await register({
                email: email.current!.value,
                password: password.current!.value,
                full_name: fullname.current!.value,
                username: username.current!.value
            });

            setIsLoading(false);

            if (response.ok) {
                sessionStorage.setItem('pending_verify_email', email.current!.value);
                setIsAlert('flex');
                setAlert({ message: data.message, type: 'success' });
               setTimeout(() => {
                    navigate('/verify-email', { replace: true });
                }, 1500);
                return;
            }

            setIsAlert('flex');
            console.log(data);
            setAlert({ message: data.detail, type: 'error' });
            return;
        }
        catch (e) {
            console.error(e);
        }
    }

    return (

        <div style={{ width: '100%', maxWidth: '440px', background: 'var(--bg-surface)', borderRadius: '18px', border: '1px solid var(--border-default)', padding: 'clamp(22px, 5vw, 32px)', boxShadow: '0 18px 50px rgba(15, 35, 75, .08)' }}>

            <AlertDialog alert={{ message: alertInfo.message, type: alertInfo.type }} display={isAlert} setdisplay={setIsAlert} />

            <div style={{ textAlign: 'center', marginBottom: '28px' }}>
              <h2 style={{ fontSize: '22px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Sign Up</h2>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginTop: '6px', marginBottom: 0 }}>Create your Merchant Core account</p>
            </div>

            <form ref={form} onSubmit={(e) => handleAuthentication(e)}>

                <div style={fieldStyle}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Full name</label>
                  <input ref={fullname} id="user-input" style={inputStyle} placeholder="Enter Fullname" type="text" required />
                </div>

                <div style={fieldStyle}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Email address</label>
                  <input ref={email} id="user-email" style={inputStyle} placeholder="Enter Email Address" required type="email" />
                </div>

                <div style={fieldStyle}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Username</label>
                  <input ref={username} id="user-email" style={inputStyle} placeholder="Enter Username" required type="text" />
                </div>

                <div style={fieldStyle}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: 'var(--text-label)', marginBottom: '8px' }}>Password</label>
                  <input ref={password} id="user-password" style={inputStyle} placeholder="Password" type="password" required />
                </div>

                <button type="submit" style={{ ...buttonStyle, opacity: isLoading ? 0.5 : 1 }} disabled={isLoading}>{isLoading ? 'Creating account…' : 'Create account'}</button>

            </form>
        </div>
    )
}
