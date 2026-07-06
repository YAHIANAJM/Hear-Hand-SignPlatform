import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useAuth } from '../../AuthContext'

interface Summary {
  total_users: number
  new_users_7d: number
  total_sessions: number
  active_sessions: number
  logins_today: number
  avg_session_seconds: number
}
interface SeriesPoint { date: string; count: number }

export default function AnalyticsPage() {
  const { token } = useAuth()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [series,  setSeries]  = useState<SeriesPoint[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) return
    const headers = { Authorization: `Bearer ${token}` }
    Promise.all([
      fetch('/api/admin/analytics/summary', { headers }).then(r => r.json()),
      fetch('/api/admin/analytics/logins-timeseries?days=14', { headers }).then(r => r.json()),
    ])
      .then(([s, t]) => { setSummary(s); setSeries(t.series ?? []) })
      .finally(() => setLoading(false))
  }, [token])

  return (
    <div style={{ padding: '28px 36px' }}>
      <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 22, fontWeight: 800, color: '#000a3f', margin: '0 0 4px' }}>Analytics</h1>
      <p style={{ fontSize: 13, color: '#757683', margin: '0 0 24px' }}>Platform usage, sessions and growth at a glance.</p>

      {loading ? (
        <p style={{ fontSize: 14, color: '#757683' }}>Loading…</p>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 28 }}>
            <Kpi icon="group" label="Total Users" value={summary?.total_users ?? 0} />
            <Kpi icon="person_add" label="New Users (7d)" value={summary?.new_users_7d ?? 0} />
            <Kpi icon="login" label="Logins Today" value={summary?.logins_today ?? 0} />
            <Kpi icon="sensors" label="Active Sessions" value={summary?.active_sessions ?? 0} />
            <Kpi icon="history" label="Total Sessions" value={summary?.total_sessions ?? 0} />
            <Kpi icon="schedule" label="Avg. Session" value={formatDuration(summary?.avg_session_seconds ?? 0)} />
          </div>

          <div style={{ background: '#fff', borderRadius: 18, border: '1px solid #e2e4e8', padding: '20px 24px' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, color: '#191c1e' }}>Logins — last 14 days</h3>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eceef0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Line type="monotone" dataKey="count" stroke="#0061a3" strokeWidth={2.5} dot={{ r: 3 }} name="Logins" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  )
}

function Kpi({ icon, label, value }: { icon: string; label: string; value: string | number }) {
  return (
    <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e2e4e8', padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 42, height: 42, borderRadius: 12, background: '#eaf2fb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <span className="material-symbols-outlined" style={{ color: '#0061a3', fontSize: 22 }}>{icon}</span>
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#000a3f' }}>{value}</p>
        <p style={{ margin: 0, fontSize: 11.5, color: '#757683', whiteSpace: 'nowrap' }}>{label}</p>
      </div>
    </div>
  )
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins}m`
  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}
