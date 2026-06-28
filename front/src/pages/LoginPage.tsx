import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import hearMeLogo from '../assets/hero.png'

export default function LoginPage() {
  const { login, user } = useAuth()
  const navigate = useNavigate()
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)

  useEffect(() => { if (user) navigate('/', { replace: true }) }, [user])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      await login(email, password)
      navigate('/', { replace: true })
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
    } finally { setLoading(false) }
  }

  return (
    <AuthLayout formSide="left">
      {/* ── Form ── */}
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '48px 52px', justifyContent: 'center', boxSizing: 'border-box' }}>

        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 40 }}>
          <img src={hearMeLogo} alt="Hear Me" style={{ width: 38, height: 38, objectFit: 'contain', borderRadius: 10 }} />
          <span style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 22, fontWeight: 800, color: '#000a3f' }}>Hear Me</span>
        </div>

        <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 30, fontWeight: 800, color: '#000a3f', margin: '0 0 6px' }}>Welcome back</h1>
        <p style={{ fontSize: 14, color: '#757683', margin: '0 0 36px' }}>Sign in to your account to continue</p>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Field label="Email" type="email" value={email} onChange={setEmail} placeholder="you@example.com" />
          <Field label="Password" type="password" value={password} onChange={setPassword} placeholder="••••••••" />

          {error && <ErrorBox msg={error} />}

          <button type="submit" disabled={loading} style={submitBtn(loading)}>
            {loading ? 'Signing in…' : 'Sign In →'}
          </button>
        </form>

        <p style={{ marginTop: 28, fontSize: 13, color: '#757683', textAlign: 'center' }}>
          Don't have an account?{' '}
          <Link to="/register" style={{ color: '#0061a3', fontWeight: 700, textDecoration: 'none' }}>Create one</Link>
        </p>
      </div>
    </AuthLayout>
  )
}

// ── Shared layout ──────────────────────────────────────────────────────────────
export function AuthLayout({ children, formSide }: { children: React.ReactNode; formSide: 'left' | 'right' }) {
  const formLeft  = formSide === 'left'

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden', fontFamily: 'Inter,sans-serif' }}>

      {/* Full-screen building background */}
      <div style={{ position: 'fixed', inset: 0, backgroundImage: 'url(/img-building.jpg)', backgroundSize: 'cover', backgroundPosition: 'center', zIndex: 0 }} />

      {/* Dark overlay — covers left 50% */}
      <div style={{ position: 'fixed', inset: 0, background: 'linear-gradient(to right, rgba(0,4,24,0.82) 50%, rgba(0,4,24,0.18) 100%)', zIndex: 1 }} />

      {/* Dot grid */}
      <div style={{ position: 'fixed', inset: 0, backgroundImage: 'radial-gradient(circle, rgba(77,168,255,0.07) 1px, transparent 1px)', backgroundSize: '28px 28px', zIndex: 2, pointerEvents: 'none' }} />

      {/* Container — fixed size, never grows */}
      <div style={{ position: 'relative', zIndex: 10, display: 'flex', width: '88vw', maxWidth: 1020, height: 620, borderRadius: 28, overflow: 'hidden', boxShadow: '0 40px 120px rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.08)', animation: 'authFadeIn 0.35s ease' }}>

        {/* Left panel */}
        <div style={{ flex: 1, height: '100%', overflow: 'hidden', background: formLeft ? '#fff' : 'transparent', border: formLeft ? 'none' : '1px solid rgba(255,255,255,0.22)', backdropFilter: formLeft ? undefined : 'blur(4px)' }}>
          {formLeft ? children : <DecorPanel />}
        </div>

        {/* Right panel */}
        <div style={{ flex: 1, height: '100%', overflow: 'hidden', background: !formLeft ? '#fff' : 'transparent', border: !formLeft ? 'none' : '1px solid rgba(255,255,255,0.22)', backdropFilter: !formLeft ? undefined : 'blur(4px)' }}>
          {!formLeft ? children : <DecorPanel />}
        </div>
      </div>

      <style>{`
        @keyframes authFadeIn {
          from { opacity: 0; transform: translateY(18px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0)    scale(1);    }
        }
        .auth-form::-webkit-scrollbar { width: 4px; }
        .auth-form::-webkit-scrollbar-track { background: transparent; }
        .auth-form::-webkit-scrollbar-thumb { background: #c5c5d3; border-radius: 4px; }
      `}</style>

      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800&family=Inter:wght@400;500;600;700&display=swap" />
    </div>
  )
}

function DecorPanel() {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px', gap: 20 }}>
      <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 26, fontWeight: 800, color: '#fff', textAlign: 'center', margin: 0, lineHeight: 1.25 }}>
        AI-Powered Sign Language
      </h2>
      <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.55)', textAlign: 'center', lineHeight: 1.75, maxWidth: 280, margin: 0 }}>
        Real-time Moroccan Sign Language recognition — 31 signs, under 200ms, powered by YOLO11.
      </p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        {['98.52% Accuracy', '31 Signs', 'Real-Time AI'].map(t => (
          <span key={t} style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 999, padding: '5px 14px', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.75)', letterSpacing: '0.04em' }}>{t}</span>
        ))}
      </div>
    </div>
  )
}

// ── Shared helpers ─────────────────────────────────────────────────────────────
export function Field({ label, type, value, onChange, placeholder, required = true }: {
  label: string; type: string; value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean
}) {
  return (
    <div>
      <label style={{ fontSize: 11, fontWeight: 700, color: '#454651', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 7 }}>{label}</label>
      <input
        type={type} value={value} required={required}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ width: '100%', padding: '12px 14px', background: '#f7f9fb', border: '1.5px solid #e2e4e8', borderRadius: 11, color: '#191c1e', fontSize: 14, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', transition: 'border 0.15s' }}
        onFocus={e => e.target.style.borderColor = '#0061a3'}
        onBlur={e => e.target.style.borderColor = '#e2e4e8'}
      />
    </div>
  )
}

export function ErrorBox({ msg }: { msg: string }) {
  return (
    <div style={{ background: '#fff0f0', border: '1.5px solid #ffb4ab', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#ba1a1a', display: 'flex', gap: 8, alignItems: 'center' }}>
      ⚠ {msg}
    </div>
  )
}

export function submitBtn(loading: boolean): React.CSSProperties {
  return {
    marginTop: 4, padding: '14px', border: 'none', borderRadius: 12,
    cursor: loading ? 'default' : 'pointer',
    background: loading ? '#c5c5d3' : 'linear-gradient(135deg,#000a3f,#0061a3)',
    color: '#fff', fontSize: 15, fontWeight: 800,
    fontFamily: 'Montserrat,sans-serif',
    boxShadow: loading ? 'none' : '0 6px 20px rgba(0,10,63,0.3)',
    transition: 'all 0.2s',
  }
}
