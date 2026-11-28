import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/authStore';
import { apiErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import { patientsApi } from '../lib/patientsApi';
import type {
  Gender,
  PatientInput,
  PatientListResponse,
  PatientStatus,
  PatientSummary,
} from '../lib/types';
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui';

type PatientForm = {
  name: string;
  age: string;
  gender: Gender;
  contact: string;
  address: string;
  ward: string;
  bed: string;
  diagnosis: string;
};

const emptyForm: PatientForm = {
  name: '',
  age: '',
  gender: 'male',
  contact: '',
  address: '',
  ward: '',
  bed: '',
  diagnosis: '',
};

export default function PatientsPage() {
  const { token, user } = useAuth();
  const [status, setStatus] = useState<'all' | PatientStatus>('all');
  const [ward, setWard] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState<PatientListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<PatientForm>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');

    try {
      setData(
        await patientsApi.list(token, {
          status: status === 'all' ? undefined : status,
          ward: ward.trim() || undefined,
          q: query.trim() || undefined,
          page,
          limit: 10,
        }),
      );
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [token, status, ward, query, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [load, reloadKey]);

  function updateFilter<K extends 'status' | 'ward' | 'query'>(key: K, value: string) {
    setPage(1);
    if (key === 'status') setStatus(value as 'all' | PatientStatus);
    if (key === 'ward') setWard(value);
    if (key === 'query') setQuery(value);
  }

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (form.name.trim().length < 2) {
      errors.name = 'Name must be at least 2 characters';
    }
    const age = Number(form.age);
    if (!form.age.trim() || !Number.isInteger(age) || age < 0 || age > 150) {
      errors.age = 'Enter an age between 0 and 150';
    }
    if (!form.ward.trim()) errors.ward = 'Ward is required';
    if (!form.bed.trim()) errors.bed = 'Bed is required';
    if (!form.diagnosis.trim()) errors.diagnosis = 'Diagnosis is required';
    return errors;
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const body: PatientInput = {
      name: form.name.trim(),
      age: Number(form.age),
      gender: form.gender,
      ward: form.ward.trim(),
      bed: form.bed.trim(),
      diagnosis: form.diagnosis.trim(),
      contact: form.contact.trim() || undefined,
      address: form.address.trim() || undefined,
    };

    setSaving(true);
    setFormError('');

    try {
      await patientsApi.create(token, body);
      setShowForm(false);
      setForm(emptyForm);
      setFieldErrors({});
      setStatus('all');
      setWard('');
      setQuery('');
      setPage(1);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setFormError(apiErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function handleDischarge(patient: PatientSummary) {
    if (!token) return;
    setBusyId(patient.id);
    try {
      await patientsApi.discharge(token, patient.id);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(patient: PatientSummary) {
    if (!token || !window.confirm(`Delete ${patient.name} (${patient.mrn})? This cannot be undone.`)) {
      return;
    }
    setBusyId(patient.id);
    try {
      await patientsApi.remove(token, patient.id);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="page">
      <PageHeader
        eyebrow="Patient care"
        title="Patients"
        subtitle="Search, admit, discharge and review patient charts."
        actions={
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setShowForm((open) => !open);
              setFormError('');
              setFieldErrors({});
            }}
          >
            {showForm ? 'Close form' : 'Admit patient'}
          </button>
        }
      />

      {showForm && (
        <form className="card panel form-panel" onSubmit={handleCreate} noValidate>
          <h2>New patient</h2>
          {formError && <div className="form-error" role="alert">{formError}</div>}

          <div className="form-grid">
            <div className="field">
              <label htmlFor="patient-name">Full name</label>
              <input id="patient-name" value={form.name} autoComplete="off"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                aria-invalid={Boolean(fieldErrors.name)} />
              {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
            </div>
            <div className="field">
              <label htmlFor="patient-age">Age</label>
              <input id="patient-age" type="number" value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                aria-invalid={Boolean(fieldErrors.age)} />
              {fieldErrors.age && <span className="field-error">{fieldErrors.age}</span>}
            </div>
            <div className="field">
              <label htmlFor="patient-gender">Gender</label>
              <select id="patient-gender" value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as Gender })}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="patient-contact">Contact (optional)</label>
              <input id="patient-contact" value={form.contact}
                onChange={(e) => setForm({ ...form, contact: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="patient-ward">Ward</label>
              <input id="patient-ward" value={form.ward}
                onChange={(e) => setForm({ ...form, ward: e.target.value })}
                aria-invalid={Boolean(fieldErrors.ward)} />
              {fieldErrors.ward && <span className="field-error">{fieldErrors.ward}</span>}
            </div>
            <div className="field">
              <label htmlFor="patient-bed">Bed</label>
              <input id="patient-bed" value={form.bed}
                onChange={(e) => setForm({ ...form, bed: e.target.value })}
                aria-invalid={Boolean(fieldErrors.bed)} />
              {fieldErrors.bed && <span className="field-error">{fieldErrors.bed}</span>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="patient-diagnosis">Diagnosis</label>
            <input id="patient-diagnosis" value={form.diagnosis}
              onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
              aria-invalid={Boolean(fieldErrors.diagnosis)} />
            {fieldErrors.diagnosis && <span className="field-error">{fieldErrors.diagnosis}</span>}
          </div>

          <div className="field">
            <label htmlFor="patient-address">Address (optional)</label>
            <input id="patient-address" value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>

          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save patient'}
          </button>
        </form>
      )}

      <div className="card panel filter-panel">
        <div className="filter-grid">
          <div className="field">
            <label htmlFor="filter-status">Status</label>
            <select id="filter-status" value={status}
              onChange={(e) => updateFilter('status', e.target.value)}>
              <option value="all">All</option>
              <option value="admitted">Admitted</option>
              <option value="discharged">Discharged</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="filter-ward">Ward</label>
            <input id="filter-ward" value={ward} placeholder="Ward A"
              onChange={(e) => updateFilter('ward', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="filter-search">Search</label>
            <input id="filter-search" value={query} placeholder="Name or MRN"
              onChange={(e) => updateFilter('query', e.target.value)} />
          </div>
        </div>
      </div>

      {loading && <LoadingState label="Loading patients…" />}
      {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}

      {!loading && !error && data && (
        <>
          <div className="table-wrap card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Ward / Bed</th>
                  <th>Status</th>
                  <th>Admitted</th>
                  <th>Treatments</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.patients.map((patient) => (
                  <tr key={patient.id}>
                    <td data-label="Patient">
                      <Link to={`/patients/${patient.id}`}><strong>{patient.name}</strong></Link>
                      <small className="cell-sub">{patient.mrn}</small>
                    </td>
                    <td data-label="Ward / Bed">{patient.ward} · {patient.bed}</td>
                    <td data-label="Status"><StatusBadge status={patient.status} /></td>
                    <td data-label="Admitted">{formatDate(patient.admittedAt)}</td>
                    <td data-label="Treatments">{patient.treatmentCount}</td>
                    <td data-label="Actions">
                      <div className="row-actions">
                        <Link className="button button-ghost button-small"
                          to={`/patients/${patient.id}`}>Open</Link>
                        {patient.status === 'admitted' && (
                          <button type="button" className="button button-small"
                            disabled={busyId === patient.id}
                            onClick={() => void handleDischarge(patient)}>
                            Discharge
                          </button>
                        )}
                        {isAdmin && (
                          <button type="button" className="button button-danger button-small"
                            disabled={busyId === patient.id}
                            onClick={() => void handleDelete(patient)}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.patients.length === 0 && (
              <EmptyState message="No patients match these filters." />
            )}
          </div>

          <div className="pagination">
            <button type="button" className="button button-ghost button-small"
              disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <span>Page {data.pagination.page} of {data.pagination.totalPages}</span>
            <button type="button" className="button button-ghost button-small"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
