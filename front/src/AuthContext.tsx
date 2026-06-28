import { createContext, useContext, useState, useEffect } from 'react'
import type { ReactNode } from 'react'

interface User { email: string; user_id: string; name?: string }
interface AuthCtx {
  user: User | null
  token: string | null
  login:    (email: string, password: string) => Promise<void>
  register: (data: RegisterData) => Promise<void>
  logout:   () => void
}
export interface RegisterData {
  firstName: string; lastName: string; email: string; password: string
  phone?: string; gender?: string; description?: string; whyJoin?: string
}

const Ctx = createContext<AuthCtx | null>(null)
const API = '/api/auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('hm_token'))
  const [user,  setUser]  = useState<User | null>(null)

  useEffect(() => {
    if (!token) return
    fetch(`${API}/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setUser(data); else logout() })
      .catch(() => logout())
  }, [])

  async function login(email: string, password: string) {
    const res  = await fetch(`${API}/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.detail ?? 'Login failed')
    _save(data.access_token)
  }

  async function register(form: RegisterData) {
    const res  = await fetch(`${API}/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: form.email, password: form.password,
        first_name: form.firstName, last_name: form.lastName,
        phone: form.phone, gender: form.gender,
        description: form.description, why_join: form.whyJoin,
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.detail ?? 'Registration failed')
    _save(data.access_token)
  }

  function logout() {
    localStorage.removeItem('hm_token')
    setToken(null); setUser(null)
  }

  function _save(t: string) {
    localStorage.setItem('hm_token', t)
    setToken(t)
    try {
      const p = JSON.parse(atob(t.split('.')[1]))
      setUser({ email: p.email, user_id: p.sub, name: p.name })
    } catch { setUser({ email: '', user_id: '' }) }
  }

  return <Ctx.Provider value={{ user, token, login, register, logout }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be inside AuthProvider')
  return ctx
}
