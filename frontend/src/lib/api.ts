import { apiPath } from './config';

export type ApiErrorDetail = {
  field: string;
  message: string;
};

export class ApiError extends Error {
  readonly status: number;
  readonly details?: ApiErrorDetail[];

  constructor(status: number, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

type ApiOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
};

/** Calls the Hono API and throws a readable ApiError on any non-2xx response. */
export async function apiFetch<T>(
  path: string,
  { method = 'GET', body, token }: ApiOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(apiPath(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const payload = (data ?? {}) as {
      error?: string;
      details?: ApiErrorDetail[];
    };
    throw new ApiError(
      response.status,
      payload.error ?? `Request failed (${response.status})`,
      payload.details,
    );
  }

  return data as T;
}

/** Turns an API failure into a short message suitable for an alert. */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details?.length) {
      const details = error.details.map((d) => d.message).join(' · ');
      return `${error.message}: ${details}`;
    }
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
