import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/authStore';
import { apiErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import {
  createStaff,
  listUsers,
  updateUserStatus,
  type StaffUser,
} from '../lib/usersApi';
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui';
import type { AuthUser } from '../auth/authStore';

type StaffForm = {
  name: string;
  email: string;
  password: string;
  role: 'admin' | 'staff';
};

const emptyForm: StaffForm = {
  name: '',
  email: '',
  password: '',
  role: 'staff',
};

export default function StaffPage() {
  const { user, token } = useAuth();

  const [form, setForm] = useState<StaffForm>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [created, setCreated] = useState<AuthUser | null>(null);
  const [saving, setSaving] = useState(false);

  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [listError, setListError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');

  const loadUsers = useCallback(async () => {
    if (!token) return;
    setLoadingUsers(true);
    setListError('');

    try {
      setUsers((await listUsers(token)).users);
    } catch (cause) {
      setListError(apiErrorMessage(cause));
    } finally {
      setLoadingUsers(false);
    }
  }, [token]);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    const timer = window.setTimeout(() => {
      void loadUsers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadUsers, user?.role]);

  if (user?.role !== 'admin') {
    return (
      <section className="page">
        <PageHeader
          eyebrow="Administration"
          title="Staff accounts"
          subtitle="Admin-only area."
        />
        <div className="card panel">
          <div className="notice notice-warning" role="status">
            <strong>Access restricted</strong>
            <p>
              Only administrators can manage staff accounts. You are signed in
              as {user?.name ?? 'a staff member'} with the{' '}
              <b>{user?.role ?? 'staff'}</b> role.
            </p>
          </div>
        </div>
      </section>
    );
  }

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (form.name.trim().length < 2) {
      errors.name = 'Name must be at least 2 characters';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Enter a valid email address';
    }
    if (form.password.length < 8) {
      errors.password = 'Password must be at least 8 characters';
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    setFormError('');
    setCreated(null);

    try {
      const result = await createStaff(token, {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
      });
      setCreated(result.user);
      setForm(emptyForm);
      await loadUsers();
    } catch (cause) {
      setFormError(apiErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function handleStatus(account: StaffUser, status: 'active' | 'rejected') {
    if (!token) return;
    setBusyId(account.id);
    setActionMessage('');
    setActionError('');

    try {
      await updateUserStatus(token, account.id, status);
      setActionMessage(
        status === 'active'
          ? `Approved ${account.name}. They can now sign in.`
          : `Rejected ${account.name}. The account was removed.`,
      );
      await loadUsers();
    } catch (cause) {
      setActionError(apiErrorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  const pending = users.filter((account) => account.status === 'pending');
  const active = users.filter((account) => account.status !== 'pending');

  return (
    <section className="page">
      <PageHeader
        eyebrow="Administration"
        title="Staff accounts"
        subtitle="Review signup requests and manage active accounts."
        actions={<span className="role-badge">Admin</span>}
      />

      {actionMessage && <div className="notice notice-success" role="status">{actionMessage}</div>}
      {actionError && <div className="form-error" role="alert">{actionError}</div>}

      <div className="card panel">
        <div className="section-heading mar-heading">
          <div>
            <p className="eyebrow">Requests</p>
            <h2>Pending Approval ({pending.length})</h2>
          </div>
          <button type="button" className="button button-ghost button-small"
            onClick={() => void loadUsers()} disabled={loadingUsers}>
            Refresh
          </button>
        </div>

        {loadingUsers && <LoadingState label="Loading accounts…" />}
        {!loadingUsers && listError && (
          <ErrorState message={listError} onRetry={() => void loadUsers()} />
        )}

        {!loadingUsers && !listError && pending.length === 0 && (
          <EmptyState message="No accounts are waiting for approval." />
        )}

        {!loadingUsers && !listError && pending.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role requested</th>
                  <th>Requested</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((account) => (
                  <tr key={account.id}>
                    <td data-label="Name"><strong>{account.name}</strong></td>
                    <td data-label="Email">{account.email}</td>
                    <td data-label="Role requested">
                      <StatusBadge status={account.role} />
                    </td>
                    <td data-label="Requested">{formatDate(account.createdAt)}</td>
                    <td data-label="Actions">
                      <div className="row-actions">
                        <button type="button" className="button button-primary button-small"
                          disabled={busyId === account.id}
                          onClick={() => void handleStatus(account, 'active')}>
                          Approve
                        </button>
                        <button type="button" className="button button-danger button-small"
                          disabled={busyId === account.id}
                          onClick={() => void handleStatus(account, 'rejected')}>
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card panel">
        <div className="section-heading mar-heading">
          <div>
            <p className="eyebrow">Directory</p>
            <h2>Active accounts ({active.length})</h2>
          </div>
        </div>

        {!loadingUsers && !listError && active.length === 0 && (
          <EmptyState message="No active accounts yet." />
        )}

        {!loadingUsers && !listError && active.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {active.map((account) => (
                  <tr key={account.id}>
                    <td data-label="Name"><strong>{account.name}</strong></td>
                    <td data-label="Email">{account.email}</td>
                    <td data-label="Role"><StatusBadge status={account.role} /></td>
                    <td data-label="Status"><StatusBadge status={account.status} /></td>
                    <td data-label="Joined">{formatDate(account.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <form className="card panel form-panel" onSubmit={handleSubmit} noValidate>
        <h2>Create an account directly</h2>
        <p className="page-subtitle">
          Accounts created here are active immediately and do not need approval.
        </p>

        {formError && <div className="form-error" role="alert">{formError}</div>}
        {created && (
          <div className="notice notice-success" role="status">
            <strong>Account created</strong>
            <p>{created.name} ({created.email}) · {created.role}</p>
          </div>
        )}

        <div className="form-grid">
          <div className="field">
            <label htmlFor="staff-name">Full name</label>
            <input id="staff-name" value={form.name} autoComplete="off"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              aria-invalid={Boolean(fieldErrors.name)} />
            {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
          </div>
          <div className="field">
            <label htmlFor="staff-email">Email address</label>
            <input id="staff-email" type="email" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              aria-invalid={Boolean(fieldErrors.email)} />
            {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
          </div>
          <div className="field">
            <label htmlFor="staff-password">Password</label>
            <input id="staff-password" type="password" value={form.password}
              autoComplete="new-password"
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              aria-invalid={Boolean(fieldErrors.password)} />
            {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}
          </div>
          <div className="field">
            <label htmlFor="staff-role">Role</label>
            <select id="staff-role" value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as 'admin' | 'staff' })}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>

        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? 'Creating…' : 'Create account'}
        </button>
      </form>
    </section>
  );
}
