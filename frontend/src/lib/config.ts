/** Base URL of the deployed Hono API. Set in .env / .env.example. */
export const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Placeholder for the fetch helper that the real screens will use. */
export function apiPath(path: string): string {
  return `${API_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
