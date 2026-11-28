import { apiFetch } from './api';
import type {
  PatientInput,
  PatientListResponse,
  PatientResponse,
  PatientUpdate,
  TreatmentInput,
  TreatmentResponse,
  TreatmentsResponse,
  TreatmentUpdate,
} from './types';

export type PatientFilters = {
  status?: 'admitted' | 'discharged';
  ward?: string;
  q?: string;
  page?: number;
  limit?: number;
};

function withQuery(path: string, params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

const patientPath = (id: string) => `/api/patients/${encodeURIComponent(id)}`;

export const patientsApi = {
  list(token: string, filters: PatientFilters = {}) {
    return apiFetch<PatientListResponse>(
      withQuery('/api/patients', {
        status: filters.status,
        ward: filters.ward,
        q: filters.q,
        page: filters.page,
        limit: filters.limit,
      }),
      { token },
    );
  },

  create(token: string, body: PatientInput) {
    return apiFetch<PatientResponse>('/api/patients', {
      method: 'POST',
      token,
      body,
    });
  },

  get(token: string, id: string) {
    return apiFetch<PatientResponse>(patientPath(id), { token });
  },

  update(token: string, id: string, body: PatientUpdate) {
    return apiFetch<PatientResponse>(patientPath(id), {
      method: 'PATCH',
      token,
      body,
    });
  },

  discharge(token: string, id: string) {
    return apiFetch<PatientResponse>(`${patientPath(id)}/discharge`, {
      method: 'POST',
      token,
      body: {},
    });
  },

  remove(token: string, id: string) {
    return apiFetch<{ ok: true }>(patientPath(id), { method: 'DELETE', token });
  },

  treatments: {
    list(token: string, patientId: string) {
      return apiFetch<TreatmentsResponse>(
        `${patientPath(patientId)}/treatments`,
        { token },
      );
    },

    create(token: string, patientId: string, body: TreatmentInput) {
      return apiFetch<TreatmentResponse>(`${patientPath(patientId)}/treatments`, {
        method: 'POST',
        token,
        body,
      });
    },

    update(
      token: string,
      patientId: string,
      treatmentId: string,
      body: TreatmentUpdate,
    ) {
      return apiFetch<TreatmentResponse>(
        `${patientPath(patientId)}/treatments/${encodeURIComponent(treatmentId)}`,
        { method: 'PATCH', token, body },
      );
    },

    remove(token: string, patientId: string, treatmentId: string) {
      return apiFetch<{ ok: true }>(
        `${patientPath(patientId)}/treatments/${encodeURIComponent(treatmentId)}`,
        { method: 'DELETE', token },
      );
    },
  },
};
