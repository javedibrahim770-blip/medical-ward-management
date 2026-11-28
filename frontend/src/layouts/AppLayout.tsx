import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/authStore.ts'

const links = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/patients', label: 'Patients', end: false },
  { to: '/staff', label: 'Staff accounts', end: false },
  { to: '/ai', label: 'AI assistant', end: false },
]

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleSignOut() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">KW</span>
          <span className="brand-text">
            <strong>Kech Ward</strong>
            <small>Teaching Hospital Kech</small>
          </span>
        </div>
        <div className="topbar-actions">
          <div className="user-block">
            <span className="user-name">{user?.name ?? 'Staff member'}</span>
            <span className="role-badge">
              {user?.role === 'admin' ? 'Admin' : 'Staff'}
            </span>
          </div>
          <button type="button" className="button button-ghost" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <div className="shell-body">
        <aside className="sidebar">
          <p className="nav-label">Navigation</p>
          <nav className="nav-list">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
          <p className="sidebar-note">
            Screen content is added in the next step.
          </p>
        </aside>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
