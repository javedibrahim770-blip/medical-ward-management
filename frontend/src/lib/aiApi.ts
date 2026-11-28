import { apiFetch } from './api';

export type WardSummary = {
  summary: string;
  source: 'ai' | 'fallback';
  model: string | null;
  notice: string | null;
  stats: {
    scope: string;
    totalPatients: number;
    admitted: number;
    discharged: number;
    wards: { ward: string; admitted: number }[];
    treatments: { scheduled: number; given: number; cancelled: number };
  };
  generatedAt: string;
};

export type WardSummaryInput = {
  ward?: string;
  notes?: string;
};

export function wardSummary(token: string, body: WardSummaryInput) {
  return apiFetch<WardSummary>('/api/ai/ward-summary', {
    method: 'POST',
    token,
    body,
  });
}
