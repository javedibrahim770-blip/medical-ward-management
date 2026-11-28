/**
 * Fast password hashing with Web Crypto (PBKDF2-SHA-256).
 *
 * bcryptjs costs ~50-100 ms of CPU per hash and exceeds the Cloudflare
 * Workers free-plan CPU limit. PBKDF2 runs in the runtime's native crypto
 * implementation and stays well inside the budget at 10k iterations.
 *
 * Stored format: pbkdf2$<iterations>$<base64 salt>$<base64 hash>
 * Legacy bcrypt hashes ($2...) are detected but never verified on Workers;
 * they must be migrated locally with scripts/migrate-passwords.mjs.
 */

const ITERATIONS = 10_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let different = 0;
  for (let i = 0; i < left.length; i++) different |= left[i] ^ right[i];
  return different === 0;
}

async function derive(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const bits = await crypto.subtle.deriveBits(
    // TS 7's typed-array variance conflicts with the WebCrypto BufferSource type.
    { name: "PBKDF2", salt: salt as never, iterations, hash: "SHA-256" },
    key,
    KEY_BITS,
  );

  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export type VerifyResult =
  | { ok: true; rehash?: string }
  | { ok: false; legacyBcrypt: boolean };

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<VerifyResult> {
  if (stored.startsWith("pbkdf2$")) {
    const [prefix, iterationText, saltText, hashText] = stored.split("$");
    const iterations = Number(iterationText);

    if (
      prefix !== "pbkdf2" ||
      !Number.isInteger(iterations) ||
      iterations <= 0 ||
      !saltText ||
      !hashText
    ) {
      return { ok: false, legacyBcrypt: false };
    }

    try {
      const expected = fromBase64(hashText);
      const actual = await derive(password, fromBase64(saltText), iterations);
      if (!constantTimeEqual(actual, expected)) {
        return { ok: false, legacyBcrypt: false };
      }

      // Refresh hashes if the iteration count is ever raised.
      const rehash = iterations === ITERATIONS ? undefined : await hashPassword(password);
      return { ok: true, rehash };
    } catch {
      return { ok: false, legacyBcrypt: false };
    }
  }

  // Legacy bcrypt hashes cannot be verified inside the CPU budget.
  if (stored.startsWith("$2")) {
    return { ok: false, legacyBcrypt: true };
  }

  return { ok: false, legacyBcrypt: false };
}

export function isLegacyBcryptHash(stored: string): boolean {
  return stored.startsWith("$2");
}
