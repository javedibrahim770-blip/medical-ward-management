export type AiBinding = {
  run(model: string, input: unknown): Promise<unknown>;
};

export type Bindings = {
  MONGODB_URI: string;
  JWT_SECRET: string;
  /** Optional comma-separated list of extra allowed frontend origins. */
  CORS_ORIGIN?: string;
  /** Present on Cloudflare Workers when the [ai] binding is configured. */
  AI?: AiBinding;
};

export type RequiredEnvKey = "MONGODB_URI" | "JWT_SECRET";

/**
 * Reads a required string environment variable.
 * Throws if it is missing or empty, so misconfiguration fails loudly
 * instead of silently using an empty string.
 */
export function requireEnv(env: Bindings, key: RequiredEnvKey): string {
  const value = env[key];

  if (!value || value.trim() === "") {
    throw new Error(`Missing environment variable: ${key}`);
  }

  return value;
}
