import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import type { CSSProperties, ReactNode } from 'react'
import { useAuth } from '../../AuthContext'
import hearMeLogo from '../../assets/hero.png'

export default function DashboardLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div style={{ height: '100vh', display: 'flex', fontFamily: 'Inter,sans-serif', overflow: 'hidden' }}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&family=Montserrat:wght@700;800&display=swap" />

      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <aside style={{ width: 248, flexShrink: 0, background: '#000a3f', color: '#fff', display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div onClick={() => navigate('/')} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '20px 20px', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <img src={hearMeLogo} alt="Hear Me" style={{ width: 32, height: 32, objectFit: 'contain', borderRadius: 8 }} />
          <span style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 17, fontWeight: 800 }}>Hear Me</span>
        </div>

        <nav style={{ flex: 1, padding: '18px 14px', overflowY: 'auto' }}>
          <SidebarSection title="Dashboard">
            <SidebarLink to="/Dashboard/analytics" icon="monitoring" label="Analytics" />
          </SidebarSection>

          <SidebarSection title="Model Data Feed">
            <SidebarLink to="/Dashboard/data-feed/images" icon="photo_camera" label="Hand Sign Images" />
            <SidebarLink to="/Dashboard/data-feed/words" icon="text_fields" label="Suggested Words" />
          </SidebarSection>
        </nav>

        <div style={{ padding: 14, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <p style={{ margin: '0 0 10px', padding: '0 6px', fontSize: 12, color: 'rgba(255,255,255,0.5)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user?.firstName} {user?.lastName}
          </p>
          <button onClick={() => navigate('/')} style={sideBtnStyle}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span> Back to App
          </button>
          <button onClick={logout} style={{ ...sideBtnStyle, color: '#ff8a80' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>logout</span> Logout
          </button>
        </div>
      </aside>

      {/* ── Content ──────────────────────────────────────────────────────── */}
      <main style={{ flex: 1, overflowY: 'auto', background: '#f5f6f8' }}>
        <Outlet />
      </main>
    </div>
  )
}

const sideBtnStyle: CSSProperties = {
  width: '100%', display: 'flex', alignItems: 'center', gap: 8,
  padding: '9px 10px', marginBottom: 4, background: 'none', border: 'none',
  borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600,
  color: 'rgba(255,255,255,0.75)', textAlign: 'left',
}

function SidebarSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <p style={{ margin: '0 0 8px', padding: '0 10px', fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)' }}>
        {title}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{children}</div>
    </div>
  )
}

function SidebarLink({ to, icon, label }: { to: string; icon: string; label: string }) {
  return (
    <NavLink
      to={to}
      style={({ isActive }) => ({
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
        borderRadius: 10, fontSize: 13.5, fontWeight: 600, textDecoration: 'none',
        color: isActive ? '#fff' : 'rgba(255,255,255,0.65)',
        background: isActive ? 'rgba(77,168,255,0.18)' : 'transparent',
        borderLeft: isActive ? '3px solid #4da8ff' : '3px solid transparent',
      })}
    >
      <span className="material-symbols-outlined" style={{ fontSize: 19 }}>{icon}</span>
      {label}
    </NavLink>
  )
}
