import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { authErrorMessage, useAuth } from '../auth/authStore.ts'
import { signup } from '../lib/usersApi.ts'

type Mode = 'login' | 'signup'
type FieldErrors = Partial<Record<'name' | 'email' | 'password', string>>

export default function LoginPage() {
  const { status, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [signupSuccess, setSignupSuccess] = useState<string | null>(null)

  if (status === 'loading') {
    return (
      <div className="auth-loading" role="status">
        <span className="spinner" aria-hidden="true" />
        Checking your session…
      </div>
    )
  }

  if (status === 'authenticated') return <Navigate to={from} replace />

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setFieldErrors({})
    setSignupSuccess(null)
  }

  function validate(): FieldErrors {
    const next: FieldErrors = {}

    if (mode === 'signup' && name.trim().length < 2) {
      next.name = 'Name must be at least 2 characters'
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Enter a valid email address'
    }
    if (mode === 'signup') {
      if (password.length < 8) next.password = 'Password must be at least 8 characters'
    } else if (!password) {
      next.password = 'Enter your password'
    }

    return next
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const errors = validate()
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setBusy(true)
    setError('')

    try {
      const cleanEmail = email.trim().toLowerCase()

      if (mode === 'login') {
        await login(cleanEmail, password)
        navigate(from, { replace: true })
      } else {
        await signup({ name: name.trim(), email: cleanEmail, password })
        setSignupSuccess(cleanEmail)
        setName('')
        setEmail('')
        setPassword('')
      }
    } catch (cause) {
      setError(authErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card card">
        <div className="brand brand-centered">
          <span className="brand-mark">KW</span>
          <span className="brand-text">
            <strong>Kech Ward</strong>
            <small>Teaching Hospital Kech</small>
          </span>
        </div>

        <div className="mode-switch" role="tablist" aria-label="Access mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`mode-button${mode === 'login' ? ' mode-button-active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`mode-button${mode === 'signup' ? ' mode-button-active' : ''}`}
            onClick={() => switchMode('signup')}
          >
            Staff Signup
          </button>
        </div>

        <h1>{mode === 'login' ? 'Welcome back' : 'Request staff access'}</h1>
        <p className="page-subtitle">
          {mode === 'login'
            ? 'Sign in with your staff account to continue.'
            : 'Create a staff account. An admin must approve it before you can sign in.'}
        </p>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        {signupSuccess && (
          <div className="notice notice-success" role="status">
            <strong>Request submitted</strong>
            <p>
              Your account <b>{signupSuccess}</b> is pending admin approval. You
              can sign in once an admin approves it.
            </p>
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => switchMode('login')}
            >
              Go to Sign in
            </button>
          </div>
        )}

        {!signupSuccess && (
          <form onSubmit={handleSubmit} noValidate>
            {mode === 'signup' && (
              <div className="field">
                <label htmlFor="name">Full name</label>
                <input
                  id="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Ward Nurse"
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && (
                  <span className="field-error">{fieldErrors.name}</span>
                )}
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@kech.local"
                aria-invalid={Boolean(fieldErrors.email)}
              />
              {fieldErrors.email && (
                <span className="field-error">{fieldErrors.email}</span>
              )}
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
                aria-invalid={Boolean(fieldErrors.password)}
              />
              {fieldErrors.password && (
                <span className="field-error">{fieldErrors.password}</span>
              )}
            </div>

            <button
              type="submit"
              className="button button-primary button-wide"
              disabled={busy}
            >
              {busy
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Request access'}
            </button>
          </form>
        )}

        <p className="auth-hint">
          {mode === 'login'
            ? 'Need an account? Use Staff Signup. An admin will approve it.'
            : 'Admins can also create active accounts directly from the Staff page.'}
        </p>
      </div>
    </main>
  )
}
