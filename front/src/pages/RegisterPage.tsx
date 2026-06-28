import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import hearMeLogo from '../assets/hero.png'
import { AuthLayout, Field, ErrorBox, submitBtn } from './LoginPage'

export default function RegisterPage() {
  const { register, user } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    firstName: '', lastName: '', phone: '', gender: '',
    description: '', whyJoin: '', email: '', password: '', confirm: '',
  })
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => { if (user) navigate('/', { replace: true }) }, [user])

  const set = (k: keyof typeof form) => (v: string) => setForm(f => ({ ...f, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (form.password !== form.confirm) { setError('Passwords do not match'); return }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return }
    setLoading(true)
    try {
      await register({ firstName: form.firstName, lastName: form.lastName, email: form.email, password: form.password, phone: form.phone, gender: form.gender, description: form.description, whyJoin: form.whyJoin })
      navigate('/', { replace: true })
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
    } finally { setLoading(false) }
  }

  return (
    <AuthLayout formSide="right">
      <div className="auth-form" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '36px 48px', overflowY: 'auto', boxSizing: 'border-box' }}>

        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <img src={hearMeLogo} alt="Hear Me" style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 9 }} />
          <span style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 20, fontWeight: 800, color: '#000a3f' }}>Hear Me</span>
        </div>

        <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 26, fontWeight: 800, color: '#000a3f', margin: '0 0 4px' }}>Create your account</h1>
        <p style={{ fontSize: 13, color: '#757683', margin: '0 0 28px' }}>Join the Moroccan Sign Language platform</p>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* Row: first + last name */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="First Name"  type="text" value={form.firstName}  onChange={set('firstName')}  placeholder="Yahya" />
            <Field label="Last Name"   type="text" value={form.lastName}   onChange={set('lastName')}   placeholder="Najm" />
          </div>

          {/* Row: phone + gender */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Phone" type="tel" value={form.phone} onChange={set('phone')} placeholder="+212 6xx xxx xxx" required={false} />
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#454651', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 7 }}>Gender</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['Male', 'Female'] as const).map(g => (
                  <button key={g} type="button" onClick={() => set('gender')(g)} style={{
                    flex: 1, padding: '11px 8px', border: `1.5px solid ${form.gender === g ? '#0061a3' : '#e2e4e8'}`,
                    borderRadius: 11, background: form.gender === g ? '#e8f0fe' : '#f7f9fb',
                    color: form.gender === g ? '#000a3f' : '#757683', fontWeight: 700, fontSize: 13,
                    cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
                  }}>{g}</button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#454651', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 7 }}>About you</label>
            <textarea
              value={form.description} onChange={e => set('description')(e.target.value)}
              placeholder="Tell us a bit about yourself…" rows={2}
              style={{ width: '100%', padding: '12px 14px', background: '#f7f9fb', border: '1.5px solid #e2e4e8', borderRadius: 11, color: '#191c1e', fontSize: 14, fontFamily: 'inherit', outline: 'none', resize: 'none', boxSizing: 'border-box', transition: 'border 0.15s' }}
              onFocus={e => e.target.style.borderColor = '#0061a3'}
              onBlur={e => e.target.style.borderColor = '#e2e4e8'}
            />
          </div>

          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#454651', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 7 }}>Why join us?</label>
            <textarea
              value={form.whyJoin} onChange={e => set('whyJoin')(e.target.value)}
              placeholder="I want to learn / help the deaf community / research…" rows={2}
              style={{ width: '100%', padding: '12px 14px', background: '#f7f9fb', border: '1.5px solid #e2e4e8', borderRadius: 11, color: '#191c1e', fontSize: 14, fontFamily: 'inherit', outline: 'none', resize: 'none', boxSizing: 'border-box', transition: 'border 0.15s' }}
              onFocus={e => e.target.style.borderColor = '#0061a3'}
              onBlur={e => e.target.style.borderColor = '#e2e4e8'}
            />
          </div>

          <Field label="Email" type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Password"         type="password" value={form.password} onChange={set('password')} placeholder="Min 6 characters" />
            <Field label="Confirm Password" type="password" value={form.confirm}  onChange={set('confirm')}  placeholder="Same password" />
          </div>

          {error && <ErrorBox msg={error} />}

          <button type="submit" disabled={loading} style={{ ...submitBtn(loading), marginTop: 6 }}>
            {loading ? 'Creating account…' : 'Create Account →'}
          </button>
        </form>

        <p style={{ marginTop: 20, fontSize: 13, color: '#757683', textAlign: 'center' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: '#0061a3', fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
        </p>
      </div>
    </AuthLayout>
  )
}
