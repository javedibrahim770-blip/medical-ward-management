/**
 * Local-only migration for legacy bcrypt password hashes.
 *
 * Cloudflare Workers cannot verify bcrypt hashes within the free-plan CPU
 * limit, so this script does the expensive verification locally in Node and
 * writes the fast Web Crypto PBKDF2 hash that src/password.ts expects.
 *
 * Usage (from backend/):
 *   $env:LEGACY_EMAIL = "user@example.com"
 *   $env:LEGACY_PASSWORD = "their-current-password"
 *   npm run migrate:passwords
 */
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { webcrypto } from "node:crypto";
import { MongoClient } from "mongodb";

dotenv.config({ path: ".dev.vars", quiet: true });

const ITERATIONS = 10_000; // must match src/password.ts

const email = process.env.LEGACY_EMAIL;
const password = process.env.LEGACY_PASSWORD;

if (!email || !password) {
  console.error("Set LEGACY_EMAIL and LEGACY_PASSWORD before running this script.");
  process.exit(1);
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return Buffer.from(binary, "binary").toString("base64");
}

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();

try {
  const users = client.db("ward_management").collection("users");
  const user = await users.findOne({ email: email.toLowerCase() });

  if (!user) {
    console.error("User not found.");
    process.exitCode = 1;
  } else if (!user.passwordHash?.startsWith("$2")) {
    console.error("This account is already using the fast password format.");
  } else {
    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      console.error("Password does not match the existing bcrypt hash.");
      process.exitCode = 1;
    } else {
      const salt = webcrypto.getRandomValues(new Uint8Array(16));
      const key = await webcrypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(password),
        "PBKDF2",
        false,
        ["deriveBits"],
      );
      const bits = await webcrypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
        key,
        256,
      );
      const passwordHash = `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;

      await users.updateOne(
        { _id: user._id },
        { $set: { passwordHash, updatedAt: new Date() } },
      );
      console.log(`Migrated password for ${email}.`);
    }
  }
} finally {
  await client.close();
}
