import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/authStore';
import { apiErrorMessage } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { wardSummary, type WardSummary } from '../lib/aiApi';
import { ErrorState, LoadingState, PageHeader } from '../components/ui';

export default function AiAssistantPage() {
  const { token } = useAuth();
  const [ward, setWard] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<WardSummary | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleGenerate(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!token) return;

    if (ward.trim().length > 50 || notes.trim().length > 500) {
      setFieldError('Ward must be 50 characters or fewer and notes 500 or fewer.');
      return;
    }

    setFieldError('');
    setError('');
    setSummary(null);
    setCopied(false);
    setLoading(true);

    try {
      setSummary(
        await wardSummary(token, {
          ward: ward.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      );
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary.summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Select the text and copy it manually.');
    }
  }

  return (
    <section className="page">
      <PageHeader
        eyebrow="Assistant"
        title="AI ward summary"
        subtitle="Generate a structured handover from current ward statistics."
      />

      <form className="card panel form-panel" onSubmit={(event) => void handleGenerate(event)} noValidate>
        <h2>Handover options</h2>
        <p className="page-subtitle">
          Read-only: this page only requests a summary and never changes patient
          records.
        </p>

        {fieldError && <div className="form-error" role="alert">{fieldError}</div>}

        <div className="form-grid">
          <div className="field">
            <label htmlFor="ai-ward">Ward focus (optional)</label>
            <input id="ai-ward" value={ward} maxLength={50}
              placeholder="e.g. Ward A"
              onChange={(e) => setWard(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ai-notes">Context notes (optional)</label>
            <textarea id="ai-notes" value={notes} maxLength={500} rows={3}
              placeholder="Anything to highlight for the handover"
              onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <p className="auth-hint">
          The current backend scopes the summary by ward using aggregate
          statistics. Free-text notes are sent with the request but are not yet
          used by the model.
        </p>

        <div className="form-actions">
          <button type="submit" className="button button-primary" disabled={loading}>
            {loading ? 'Generating…' : 'Generate summary'}
          </button>
          <button type="button" className="button button-ghost"
            onClick={() => { setWard(''); setNotes(''); setSummary(null); setError(''); }}>
            Clear
          </button>
        </div>
      </form>

      {loading && <LoadingState label="Asking the AI assistant…" />}
      {!loading && error && <ErrorState message={error} onRetry={() => void handleGenerate()} />}

      {!loading && summary && (
        <div className="card panel ai-result">
          <div className="ai-result-head">
            <div>
              <p className="eyebrow">Handover summary</p>
              <h2>Ward handover</h2>
            </div>
            <div className="ai-result-actions">
              <span className={`badge badge-${summary.source === 'ai' ? 'given' : 'scheduled'}`}>
                {summary.source === 'ai' ? 'AI generated' : 'Rule-based'}
              </span>
              <button type="button" className="button button-ghost button-small"
                onClick={() => void handleCopy()}>
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          {summary.notice && <div className="notice" role="status">{summary.notice}</div>}

          <p className="ai-summary">{summary.summary}</p>

          <div className="stat-grid ai-stats">
            <div className="stat-card">
              <span className="stat-label">Scope</span>
              <strong className="stat-value stat-small">{summary.stats.scope}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Total records</span>
              <strong className="stat-value">{summary.stats.totalPatients}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Admitted</span>
              <strong className="stat-value stat-admitted">{summary.stats.admitted}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Discharged</span>
              <strong className="stat-value">{summary.stats.discharged}</strong>
            </div>
          </div>

          <div className="ai-treatment-line">
            Treatments: {summary.stats.treatments.scheduled} scheduled ·{' '}
            {summary.stats.treatments.given} given ·{' '}
            {summary.stats.treatments.cancelled} cancelled
          </div>

          {summary.stats.wards.length > 0 && (
            <ul className="ai-wards">
              {summary.stats.wards.map((item) => (
                <li key={item.ward}>
                  <strong>{item.ward}</strong> — {item.admitted} admitted
                </li>
              ))}
            </ul>
          )}

          <p className="treatment-meta">
            {summary.model ? `Model: ${summary.model} · ` : ''}
            Generated {formatDateTime(summary.generatedAt)}
          </p>
        </div>
      )}
    </section>
  );
}
