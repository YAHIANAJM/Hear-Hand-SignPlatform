import { useState } from 'react'
import { useAuth } from './AuthContext'
import hearMeLogo from './assets/hero.png'

interface Props { onClose?: () => void }

export default function AuthPage({ onClose }: Props) {
  const { login, register } = useAuth()
  const [mode,     setMode]     = useState<'login' | 'register'>('login')
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'login') await login(email, password)
      else                  await register({ email, password, firstName: '', lastName: '' })
      onClose?.()
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      onClick={onClose ? (e => { if (e.target === e.currentTarget) onClose() }) : undefined}
      style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: onClose
          ? 'rgba(0,4,24,0.82)'
          : 'linear-gradient(135deg, #000a3f 0%, #001a72 60%, #0061a3 100%)',
        backdropFilter: onClose ? 'blur(10px)' : undefined,
        fontFamily: 'Inter, sans-serif',
      }}
    >
      {/* dot grid */}
      <div style={{ position: 'fixed', inset: 0, backgroundImage: 'radial-gradient(circle, rgba(77,168,255,0.07) 1px, transparent 1px)', backgroundSize: '28px 28px', pointerEvents: 'none' }} />

      <div style={{
        position: 'relative', width: 420,
        background: 'linear-gradient(160deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
        backdropFilter: 'blur(24px)',
        border: '1px solid rgba(77,168,255,0.22)',
        borderRadius: 28, padding: '44px 40px',
        boxShadow: '0 32px 100px rgba(0,0,0,0.6)',
      }}>

        {/* Close button (overlay mode only) */}
        {onClose && (
          <button onClick={onClose} style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>×</button>
        )}

        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, justifyContent: 'center' }}>
          <img src={hearMeLogo} alt="Hear Me" style={{ width: 42, height: 42, objectFit: 'contain', borderRadius: 12 }} />
          <span style={{ fontFamily: 'Montserrat, sans-serif', fontSize: 26, fontWeight: 800, color: '#fff' }}>Hear Me</span>
        </div>
        <p style={{ textAlign: 'center', fontSize: 13, color: 'rgba(255,255,255,0.35)', marginTop: 0, marginBottom: 30 }}>
          Moroccan Sign Language AI Platform
        </p>

        {/* Tab switcher */}
        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.06)', borderRadius: 14, padding: 4, marginBottom: 26, border: '1px solid rgba(255,255,255,0.06)' }}>
          {(['login', 'register'] as const).map(m => (
            <button key={m} onClick={() => { setMode(m); setError('') }} style={{
              flex: 1, padding: '11px', border: 'none', borderRadius: 11, cursor: 'pointer',
              fontFamily: 'inherit', fontSize: 14, fontWeight: 700,
              background: mode === m ? 'rgba(77,168,255,0.18)' : 'transparent',
              color: mode === m ? '#4da8ff' : 'rgba(255,255,255,0.35)',
              transition: 'all 0.15s',
              borderBottom: mode === m ? '2px solid #4da8ff' : '2px solid transparent',
            }}>
              {m === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.09em', textTransform: 'uppercase', display: 'block', marginBottom: 7 }}>Email</label>
            <input
              type="email" required value={email} onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com" autoFocus
              style={{ width: '100%', padding: '13px 15px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, color: '#fff', fontSize: 14, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', transition: 'border 0.15s' }}
              onFocus={e => e.target.style.borderColor = 'rgba(77,168,255,0.5)'}
              onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
            />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.09em', textTransform: 'uppercase', display: 'block', marginBottom: 7 }}>Password</label>
            <input
              type="password" required value={password} onChange={e => setPassword(e.target.value)}
              placeholder="••••••••" minLength={6}
              style={{ width: '100%', padding: '13px 15px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, color: '#fff', fontSize: 14, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', transition: 'border 0.15s' }}
              onFocus={e => e.target.style.borderColor = 'rgba(77,168,255,0.5)'}
              onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
            />
          </div>

          {error && (
            <div style={{ background: 'rgba(186,26,26,0.15)', border: '1px solid rgba(186,26,26,0.35)', borderRadius: 10, padding: '11px 14px', fontSize: 13, color: '#ffb4ab', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 16 }}>⚠</span> {error}
            </div>
          )}

          <button type="submit" disabled={loading} style={{
            marginTop: 6, padding: '15px', border: 'none', borderRadius: 14,
            cursor: loading ? 'default' : 'pointer',
            background: loading ? 'rgba(77,168,255,0.3)' : 'linear-gradient(135deg, #4da8ff, #0061a3)',
            color: '#fff', fontSize: 15, fontWeight: 800,
            fontFamily: 'Montserrat, sans-serif',
            boxShadow: loading ? 'none' : '0 6px 24px rgba(77,168,255,0.35)',
            transition: 'all 0.2s',
          }}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In →' : 'Create Account →'}
          </button>
        </form>
      </div>

      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800&family=Inter:wght@400;500;700&display=swap" />
    </div>
  )
}
