import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/authStore';
import { apiErrorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import { patientsApi } from '../lib/patientsApi';
import type { PatientSummary } from '../lib/types';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';

type DashboardData = {
  admitted: number;
  discharged: number;
  wards: { ward: string; count: number }[];
  recent: PatientSummary[];
};

export default function DashboardPage() {
  const { token } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');

    try {
      const [admittedResponse, dischargedResponse, wardResponse] =
        await Promise.all([
          patientsApi.list(token, { status: 'admitted', limit: 1 }),
          patientsApi.list(token, { status: 'discharged', limit: 1 }),
          patientsApi.list(token, { status: 'admitted', limit: 100 }),
        ]);

      const counts = new Map<string, number>();
      for (const patient of wardResponse.patients) {
        counts.set(patient.ward, (counts.get(patient.ward) ?? 0) + 1);
      }

      setData({
        admitted: admittedResponse.pagination.total,
        discharged: dischargedResponse.pagination.total,
        wards: [...counts.entries()]
          .map(([ward, count]) => ({ ward, count }))
          .sort((a, b) => b.count - a.count),
        recent: [...wardResponse.patients]
          .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt))
          .slice(0, 5),
      });
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const maxWardCount = data?.wards[0]?.count ?? 1;

  return (
    <section className="page">
      <PageHeader
        eyebrow="Overview"
        title="Ward dashboard"
        subtitle="A quick view of today's ward activity."
        actions={
          <Link className="button button-primary" to="/patients">
            View patients
          </Link>
        }
      />

      {loading && <LoadingState label="Loading ward overview…" />}
      {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}

      {!loading && !error && data && (
        <>
          <div className="stat-grid">
            <div className="card stat-card">
              <span className="stat-label">Total records</span>
              <strong className="stat-value">
                {data.admitted + data.discharged}
              </strong>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Admitted</span>
              <strong className="stat-value stat-admitted">{data.admitted}</strong>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Discharged</span>
              <strong className="stat-value">{data.discharged}</strong>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Active wards</span>
              <strong className="stat-value">{data.wards.length}</strong>
            </div>
          </div>

          <div className="dashboard-grid">
            <div className="card panel">
              <h2>Ward occupancy</h2>
              {data.wards.length === 0 ? (
                <EmptyState message="No admitted patients yet." />
              ) : (
                <ul className="ward-list">
                  {data.wards.map((ward) => (
                    <li key={ward.ward}>
                      <div className="ward-row">
                        <span>{ward.ward}</span>
                        <strong>{ward.count}</strong>
                      </div>
                      <div className="meter">
                        <span
                          style={{
                            width: `${Math.round((ward.count / maxWardCount) * 100)}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card panel">
              <h2>Recent admissions</h2>
              {data.recent.length === 0 ? (
                <EmptyState message="No recent admissions to show." />
              ) : (
                <ul className="recent-list">
                  {data.recent.map((patient) => (
                    <li key={patient.id}>
                      <Link to={`/patients/${patient.id}`}>
                        <strong>{patient.name}</strong>
                        <span>{patient.mrn}</span>
                      </Link>
                      <span className="recent-meta">
                        {patient.ward} · Bed {patient.bed} · {formatDate(patient.admittedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
