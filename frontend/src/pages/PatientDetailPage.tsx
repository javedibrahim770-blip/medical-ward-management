import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/authStore';
import { apiErrorMessage } from '../lib/api';
import {
  formatDate,
  karachiDateKey,
  karachiTimeNow,
  marEntryToIso,
} from '../lib/format';
import { patientsApi } from '../lib/patientsApi';
import type {
  Gender,
  Patient,
  PatientUpdate,
  Treatment,
  TreatmentInput,
  TreatmentStatus,
  TreatmentType,
  TreatmentUpdate,
} from '../lib/types';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../components/ui';

type EditForm = {
  name: string;
  age: string;
  gender: Gender;
  contact: string;
  address: string;
  ward: string;
  bed: string;
  diagnosis: string;
};

type MarEntries = Record<string, string>;
type ParsedNotes = { entries: MarEntries; free: string };
type CellRef = { treatmentId: string; key: string };

const MAR_START = '[MAR]';
const MAR_END = '[/MAR]';

function inputToKey(value: string): string {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}-${month}-${year}` : '';
}

function keyToInput(key: string): string {
  const [day, month, year] = key.split('-');
  return day && month && year ? `${year}-${month}-${day}` : '';
}

function sortKey(key: string): string {
  const [day, month, year] = key.split('-');
  return `${year}-${month}-${day}`;
}

const TODAY_KEY = karachiDateKey(new Date());
const TODAY_INPUT = keyToInput(TODAY_KEY);

function parseMarNotes(notes: string | null): ParsedNotes {
  if (!notes) return { entries: {}, free: '' };

  const start = notes.indexOf(MAR_START);
  const end = notes.indexOf(MAR_END);
  if (start < 0 || end < start) return { entries: {}, free: notes };

  const entries: MarEntries = {};
  for (const line of notes.slice(start + MAR_START.length, end).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const separator = trimmed.indexOf('=');
    if (separator > 0) {
      entries[trimmed.slice(0, separator)] = trimmed.slice(separator + 1);
    }
  }

  const free = `${notes.slice(0, start)} ${notes.slice(end + MAR_END.length)}`.trim();
  return { entries, free };
}

function serializeMarNotes(entries: MarEntries, free: string): string {
  const lines = Object.entries(entries)
    .filter(([, value]) => value)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`);

  const base = free.trim();
  if (lines.length === 0) return base.slice(0, 500);

  const block = `${MAR_START}\n${lines.join('\n')}\n${MAR_END}`;
  return `${base ? `${base}\n` : ''}${block}`.slice(0, 500);
}

const emptyTreatment: TreatmentInput = {
  type: 'medication',
  name: '',
  dose: '',
  frequency: '',
  route: '',
  notes: '',
  status: 'scheduled',
};

export default function PatientDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [patient, setPatient] = useState<Patient | null>(null);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const [chartOpen, setChartOpen] = useState(false);
  const [editingTreatmentId, setEditingTreatmentId] = useState<string | null>(null);
  const [chartForm, setChartForm] = useState<TreatmentInput>(emptyTreatment);
  const [chartErrors, setChartErrors] = useState<Record<string, string>>({});
  const [chartError, setChartError] = useState('');
  const [chartSaving, setChartSaving] = useState(false);

  const [addedDates, setAddedDates] = useState<string[]>([]);
  const [newDate, setNewDate] = useState(TODAY_INPUT);
  const [draft, setDraft] = useState<Record<string, MarEntries>>({});
  const [editingCell, setEditingCell] = useState<CellRef | null>(null);
  const [cellTime, setCellTime] = useState('');
  const [savingRecord, setSavingRecord] = useState(false);
  const [recordMessage, setRecordMessage] = useState('');
  const [recordError, setRecordError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');

    try {
      const [patientResult, treatmentResult] = await Promise.all([
        patientsApi.get(token, id),
        patientsApi.treatments.list(token, id),
      ]);
      setPatient(patientResult.patient);
      setTreatments(treatmentResult.treatments);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, reloadKey]);

  const dates = useMemo(() => {
    const base = patient ? [karachiDateKey(patient.admittedAt)] : [];
    return [...new Set([...base, ...addedDates])]
      .filter(Boolean)
      .sort((left, right) => sortKey(left).localeCompare(sortKey(right)));
  }, [patient, addedDates]);

  function getEntries(treatment: Treatment): MarEntries {
    return draft[treatment.id] ?? parseMarNotes(treatment.notes).entries;
  }

  const dirtyIds = treatments
    .filter((treatment) => {
      const saved = parseMarNotes(treatment.notes).entries;
      return JSON.stringify(getEntries(treatment)) !== JSON.stringify(saved);
    })
    .map((treatment) => treatment.id);

  function openEdit() {
    if (!patient) return;
    setEditForm({
      name: patient.name,
      age: String(patient.age),
      gender: patient.gender,
      contact: patient.contact ?? '',
      address: patient.address ?? '',
      ward: patient.ward,
      bed: patient.bed,
      diagnosis: patient.diagnosis,
    });
    setEditErrors({});
    setEditError('');
    setEditOpen(true);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !editForm) return;

    const errors: Record<string, string> = {};
    if (editForm.name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
    const age = Number(editForm.age);
    if (!Number.isInteger(age) || age < 0 || age > 150) errors.age = 'Enter an age between 0 and 150';
    if (!editForm.ward.trim()) errors.ward = 'Ward is required';
    if (!editForm.bed.trim()) errors.bed = 'Bed is required';
    if (!editForm.diagnosis.trim()) errors.diagnosis = 'Diagnosis is required';
    setEditErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const body: PatientUpdate = {
      name: editForm.name.trim(),
      age: Number(editForm.age),
      gender: editForm.gender,
      ward: editForm.ward.trim(),
      bed: editForm.bed.trim(),
      diagnosis: editForm.diagnosis.trim(),
      contact: editForm.contact.trim() || undefined,
      address: editForm.address.trim() || undefined,
    };

    setEditSaving(true);
    setEditError('');
    try {
      await patientsApi.update(token, id, body);
      setEditOpen(false);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setEditError(apiErrorMessage(cause));
    } finally {
      setEditSaving(false);
    }
  }

  async function handleDischarge() {
    if (!token) return;
    try {
      await patientsApi.discharge(token, id);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    }
  }

  async function handleDeletePatient() {
    if (!token || !window.confirm('Delete this patient and the whole treatment chart? This cannot be undone.')) {
      return;
    }
    try {
      await patientsApi.remove(token, id);
      navigate('/patients');
    } catch (cause) {
      setError(apiErrorMessage(cause));
    }
  }

  function openAddTreatment() {
    setEditingTreatmentId(null);
    setChartForm(emptyTreatment);
    setChartErrors({});
    setChartError('');
    setChartOpen(true);
  }

  function openEditTreatment(treatment: Treatment) {
    setEditingTreatmentId(treatment.id);
    setChartForm({
      type: treatment.type,
      name: treatment.name,
      dose: treatment.dose ?? '',
      frequency: treatment.frequency ?? '',
      route: treatment.route ?? '',
      notes: treatment.notes ?? '',
      status: treatment.status,
    });
    setChartErrors({});
    setChartError('');
    setChartOpen(true);
  }

  async function saveTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;

    const errors: Record<string, string> = {};
    if (chartForm.name.trim().length < 1) errors.name = 'Treatment name is required';
    setChartErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const body: TreatmentInput = {
      type: chartForm.type,
      name: chartForm.name.trim(),
      status: chartForm.status,
    };
    for (const key of ['dose', 'frequency', 'route', 'notes'] as const) {
      const value = chartForm[key]?.trim();
      if (value) body[key] = value;
    }

    setChartSaving(true);
    setChartError('');
    try {
      if (editingTreatmentId) {
        await patientsApi.treatments.update(token, id, editingTreatmentId, body);
      } else {
        await patientsApi.treatments.create(token, id, body);
      }
      setChartOpen(false);
      setEditingTreatmentId(null);
      setChartForm(emptyTreatment);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setChartError(apiErrorMessage(cause));
    } finally {
      setChartSaving(false);
    }
  }

  async function deleteTreatment(treatment: Treatment) {
    if (!token || !window.confirm(`Delete treatment "${treatment.name}"?`)) return;
    try {
      await patientsApi.treatments.remove(token, id, treatment.id);
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setRecordError(apiErrorMessage(cause));
    }
  }

  function addDate() {
    const key = inputToKey(newDate);
    if (!key) return;
    setAddedDates((previous) =>
      previous.includes(key) ? previous : [...previous, key],
    );
  }

  function openCell(treatmentId: string, key: string) {
    const treatment = treatments.find((item) => item.id === treatmentId);
    if (!treatment) return;
    setEditingCell({ treatmentId, key });
    setCellTime(getEntries(treatment)[key] ?? '');
  }

  function commitCell() {
    if (!editingCell) return;
    const { treatmentId, key } = editingCell;
    const treatment = treatments.find((item) => item.id === treatmentId);

    setDraft((previous) => {
      const base = previous[treatmentId] ?? parseMarNotes(treatment?.notes ?? null).entries;
      const next = { ...base };
      const value = cellTime.trim();
      if (value) next[key] = value;
      else delete next[key];
      return { ...previous, [treatmentId]: next };
    });

    setEditingCell(null);
    setCellTime('');
  }

  function resetRecord() {
    setDraft({});
    setEditingCell(null);
    setCellTime('');
    setRecordMessage('');
    setRecordError('');
  }

  async function saveRecord() {
    if (!token || dirtyIds.length === 0) return;
    setSavingRecord(true);
    setRecordMessage('');
    setRecordError('');

    const updates: { treatmentId: string; body: TreatmentUpdate }[] = [];
    for (const treatmentId of dirtyIds) {
      const treatment = treatments.find((item) => item.id === treatmentId);
      if (!treatment) continue;

      const entries = getEntries(treatment);
      const notes = serializeMarNotes(entries, parseMarNotes(treatment.notes).free);
      const body: TreatmentUpdate = { notes };

      const filled = Object.entries(entries).filter(([, value]) => value);
      if (filled.length > 0) {
        const earliest = [...filled].sort(([left], [right]) => {
          const leftParts = left.split('|');
          const rightParts = right.split('|');
          return (
            sortKey(leftParts[0]).localeCompare(sortKey(rightParts[0])) ||
            leftParts[1].localeCompare(rightParts[1])
          );
        })[0];
        const [dateKey] = earliest[0].split('|');
        body.status = 'given';
        body.givenAt = marEntryToIso(dateKey, earliest[1]);
      }

      updates.push({ treatmentId, body });
    }

    if (updates.some((update) => (update.body.notes ?? '').length > 500)) {
      setRecordError('Too many MAR entries for one treatment (500 character note limit).');
      setSavingRecord(false);
      return;
    }

    try {
      await Promise.all(
        updates.map((update) =>
          patientsApi.treatments.update(token, id, update.treatmentId, update.body),
        ),
      );
      setDraft({});
      setRecordMessage('Record saved.');
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setRecordError(apiErrorMessage(cause));
    } finally {
      setSavingRecord(false);
    }
  }

  return (
    <section className="page">
      <div className="detail-topbar">
        <div>
          <p className="detail-topbar-eyebrow">Patient care</p>
          <h1>{patient ? patient.name : 'Patient detail'}</h1>
          <p className="detail-topbar-sub">
            {patient ? `${patient.mrn} · ${patient.ward}, Bed ${patient.bed}` : 'Loading patient…'}
          </p>
        </div>
        <Link className="button button-light" to="/patients">
          Back to patients
        </Link>
      </div>

      {loading && <LoadingState label="Loading patient chart…" />}
      {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}

      {!loading && !error && patient && (
        <>
          <div className="card panel summary-card-blue">
            <div className="summary-bar">
              <div><span className="stat-label">Patient Name</span><strong>{patient.name}</strong></div>
              <div><span className="stat-label">MRN</span><strong>{patient.mrn}</strong></div>
              <div><span className="stat-label">Bed No.</span><strong>{patient.bed}</strong></div>
              <div><span className="stat-label">Age</span><strong>{patient.age}</strong></div>
              <div><span className="stat-label">Gender / Sex</span><strong>{patient.gender}</strong></div>
              <div><span className="stat-label">Admission Date</span><strong>{formatDate(patient.admittedAt)}</strong></div>
              <div><span className="stat-label">Ward</span><strong>{patient.ward}</strong></div>
              <div><span className="stat-label">Status</span><StatusBadge status={patient.status} /></div>
            </div>
            <div className="diagnosis-block">
              <span className="stat-label">Diagnosis</span>
              <p>{patient.diagnosis}</p>
            </div>
            <p className="treatment-meta">
              Contact: {patient.contact ?? '—'} · Address: {patient.address ?? '—'} · Discharged: {formatDate(patient.dischargedAt)}
            </p>
            <div className="panel-actions">
              <button type="button" className="button button-ghost" onClick={openEdit}>
                Edit details
              </button>
              {patient.status === 'admitted' && (
                <button type="button" className="button" onClick={() => void handleDischarge()}>
                  Discharge patient
                </button>
              )}
              {isAdmin && (
                <button type="button" className="button button-danger"
                  onClick={() => void handleDeletePatient()}>
                  Delete patient
                </button>
              )}
            </div>
          </div>

          {editOpen && editForm && (
            <form className="card panel form-panel" onSubmit={saveEdit} noValidate>
              <h2>Edit patient details</h2>
              {editError && <div className="form-error" role="alert">{editError}</div>}
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="edit-name">Full name</label>
                  <input id="edit-name" value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    aria-invalid={Boolean(editErrors.name)} />
                  {editErrors.name && <span className="field-error">{editErrors.name}</span>}
                </div>
                <div className="field">
                  <label htmlFor="edit-age">Age</label>
                  <input id="edit-age" type="number" value={editForm.age}
                    onChange={(e) => setEditForm({ ...editForm, age: e.target.value })}
                    aria-invalid={Boolean(editErrors.age)} />
                  {editErrors.age && <span className="field-error">{editErrors.age}</span>}
                </div>
                <div className="field">
                  <label htmlFor="edit-gender">Gender</label>
                  <select id="edit-gender" value={editForm.gender}
                    onChange={(e) => setEditForm({ ...editForm, gender: e.target.value as Gender })}>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="edit-contact">Contact</label>
                  <input id="edit-contact" value={editForm.contact}
                    onChange={(e) => setEditForm({ ...editForm, contact: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="edit-ward">Ward</label>
                  <input id="edit-ward" value={editForm.ward}
                    onChange={(e) => setEditForm({ ...editForm, ward: e.target.value })}
                    aria-invalid={Boolean(editErrors.ward)} />
                  {editErrors.ward && <span className="field-error">{editErrors.ward}</span>}
                </div>
                <div className="field">
                  <label htmlFor="edit-bed">Bed</label>
                  <input id="edit-bed" value={editForm.bed}
                    onChange={(e) => setEditForm({ ...editForm, bed: e.target.value })}
                    aria-invalid={Boolean(editErrors.bed)} />
                  {editErrors.bed && <span className="field-error">{editErrors.bed}</span>}
                </div>
              </div>
              <div className="field">
                <label htmlFor="edit-diagnosis">Diagnosis</label>
                <input id="edit-diagnosis" value={editForm.diagnosis}
                  onChange={(e) => setEditForm({ ...editForm, diagnosis: e.target.value })}
                  aria-invalid={Boolean(editErrors.diagnosis)} />
                {editErrors.diagnosis && <span className="field-error">{editErrors.diagnosis}</span>}
              </div>
              <div className="field">
                <label htmlFor="edit-address">Address</label>
                <input id="edit-address" value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
              </div>
              <div className="form-actions">
                <button type="submit" className="button button-primary" disabled={editSaving}>
                  {editSaving ? 'Saving…' : 'Save changes'}
                </button>
                <button type="button" className="button button-ghost" onClick={() => setEditOpen(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="card panel mar-card">
            <div className="mar-header">
              <div>
                <p className="mar-header-eyebrow">Medication Administration Record</p>
                <h2>Treatment chart</h2>
              </div>
              <div className="mar-header-tools">
                <div className="date-add">
                  <label htmlFor="mar-new-date">Add New Date</label>
                  <input id="mar-new-date" type="date" value={newDate}
                    onChange={(e) => setNewDate(e.target.value)} />
                  <button type="button" className="button button-light button-small" onClick={addDate}>
                    + Add New Date
                  </button>
                </div>
                <button type="button" className="button button-light button-small" onClick={openAddTreatment}>
                  Add treatment
                </button>
              </div>
            </div>

            {recordError && <div className="form-error" role="alert">{recordError}</div>}
            {recordMessage && <div className="notice notice-success" role="status">{recordMessage}</div>}

            {chartOpen && (
              <form className="card panel form-panel" onSubmit={saveTreatment} noValidate>
                <h2>{editingTreatmentId ? 'Edit treatment' : 'New treatment'}</h2>
                {chartError && <div className="form-error" role="alert">{chartError}</div>}
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="chart-type">Type</label>
                    <select id="chart-type" value={chartForm.type}
                      onChange={(e) => setChartForm({ ...chartForm, type: e.target.value as TreatmentType })}>
                      <option value="medication">Medication</option>
                      <option value="procedure">Procedure</option>
                      <option value="observation">Observation</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="chart-name">Medicine Name</label>
                    <input id="chart-name" value={chartForm.name}
                      onChange={(e) => setChartForm({ ...chartForm, name: e.target.value })}
                      aria-invalid={Boolean(chartErrors.name)} />
                    {chartErrors.name && <span className="field-error">{chartErrors.name}</span>}
                  </div>
                  <div className="field">
                    <label htmlFor="chart-dose">Dose</label>
                    <input id="chart-dose" value={chartForm.dose ?? ''}
                      onChange={(e) => setChartForm({ ...chartForm, dose: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="chart-route">Route</label>
                    <input id="chart-route" value={chartForm.route ?? ''}
                      onChange={(e) => setChartForm({ ...chartForm, route: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="chart-frequency">Frequency</label>
                    <input id="chart-frequency" value={chartForm.frequency ?? ''}
                      onChange={(e) => setChartForm({ ...chartForm, frequency: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="chart-status">Status</label>
                    <select id="chart-status" value={chartForm.status}
                      onChange={(e) => setChartForm({ ...chartForm, status: e.target.value as TreatmentStatus })}>
                      <option value="scheduled">Scheduled</option>
                      <option value="given">Given</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="chart-notes">Notes</label>
                  <input id="chart-notes" value={chartForm.notes ?? ''}
                    onChange={(e) => setChartForm({ ...chartForm, notes: e.target.value })} />
                </div>
                <div className="form-actions">
                  <button type="submit" className="button button-primary" disabled={chartSaving}>
                    {chartSaving ? 'Saving…' : editingTreatmentId ? 'Update treatment' : 'Add treatment'}
                  </button>
                  <button type="button" className="button button-ghost"
                    onClick={() => { setChartOpen(false); setEditingTreatmentId(null); }}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {treatments.length === 0 ? (
              <EmptyState message="No treatments recorded yet." />
            ) : (
              <div className="table-wrap">
                <table className="data-table mar-table">
                  <thead>
                    <tr>
                      <th rowSpan={2}>Sr. No.</th>
                      <th rowSpan={2}>Medicine Name</th>
                      <th rowSpan={2}>Route</th>
                      <th rowSpan={2}>Frequency</th>
                      {dates.map((date) => (
                        <th key={date} colSpan={2}>{date}</th>
                      ))}
                      <th rowSpan={2}>Actions</th>
                    </tr>
                    <tr>
                      {dates.flatMap((date) => [
                        <th key={`${date}-AM`}>AM</th>,
                        <th key={`${date}-PM`}>PM</th>,
                      ])}
                    </tr>
                  </thead>
                  <tbody>
                    {treatments.map((treatment, index) => {
                      const entries = getEntries(treatment);
                      return (
                        <tr key={treatment.id}>
                          <td data-label="Sr. No.">{index + 1}</td>
                          <td data-label="Medicine Name">
                            <strong>{treatment.name}</strong>
                            <small className="cell-sub">
                              {[treatment.type, treatment.dose].filter(Boolean).join(' · ')}
                            </small>
                          </td>
                          <td data-label="Route">{treatment.route ?? '—'}</td>
                          <td data-label="Frequency">{treatment.frequency ?? '—'}</td>
                          {dates.flatMap((date) =>
                            (['AM', 'PM'] as const).map((slot) => {
                              const key = `${date}|${slot}`;
                              const value = entries[key];
                              const isEditing =
                                editingCell?.treatmentId === treatment.id &&
                                editingCell.key === key;

                              return (
                                <td key={key} data-label={`${slot} ${date}`}>
                                  {isEditing ? (
                                    <div className="mar-edit">
                                      <input type="time" autoFocus value={cellTime}
                                        onChange={(event) => setCellTime(event.target.value)}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Enter') commitCell();
                                          if (event.key === 'Escape') setEditingCell(null);
                                        }} />
                                      <button type="button" className="button button-ghost button-small"
                                        onClick={() => setCellTime(karachiTimeNow())}>
                                        Now
                                      </button>
                                      <button type="button" className="button button-primary button-small"
                                        onClick={commitCell}>
                                        OK
                                      </button>
                                      <button type="button" className="button button-ghost button-small"
                                        onClick={() => setEditingCell(null)}>
                                        ×
                                      </button>
                                    </div>
                                  ) : (
                                    <button type="button"
                                      className={`mar-cell${value ? ' mar-cell-filled' : ''}`}
                                      onClick={() => openCell(treatment.id, key)}>
                                      {value || '—'}
                                    </button>
                                  )}
                                </td>
                              );
                            }),
                          )}
                          <td data-label="Actions">
                            <div className="row-actions">
                              <button type="button" className="button button-ghost button-small"
                                onClick={() => openEditTreatment(treatment)}>
                                Edit
                              </button>
                              {isAdmin && (
                                <button type="button" className="button button-danger button-small"
                                  onClick={() => void deleteTreatment(treatment)}>
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mar-footer">
              <div className="legend">
                <span><i className="legend-blank" /> Blank = Not recorded</span>
                <span><i className="legend-filled" /> Blue = Time entered</span>
              </div>
              <div className="mar-actions">
                <button type="button" className="button button-primary button-small"
                  disabled={dirtyIds.length === 0 || savingRecord}
                  onClick={() => void saveRecord()}>
                  {savingRecord ? 'Saving…' : `Save Record${dirtyIds.length ? ` (${dirtyIds.length})` : ''}`}
                </button>
                <button type="button" className="button button-ghost button-small"
                  onClick={resetRecord}>
                  Reset
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
