import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import authRoutes from "./routes/auth";
import patientRoutes from "./routes/patients";
import userRoutes from "./routes/users";
import aiRoutes from "./routes/ai";
import type { AppEnv } from "./auth";
import { pingDatabase } from "./db";
import { mongoMiddleware } from "./mongo";
import { requireEnv } from "./env";

const app = new Hono<AppEnv>();

// Local Vite origins. Production and Pages preview origins are handled below.
const defaultOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
];

const PRODUCTION_ORIGIN = "https://f9aadde9.kech-ward-frontend.pages.dev";

// Matches the project apex and any Cloudflare Pages deployment/preview name,
// e.g. https://f9aadde9.kech-ward-frontend.pages.dev or
// https://preview-123.kech-ward-frontend.pages.dev
const PAGES_ORIGIN_PATTERN =
  /^https:\/\/(?:[a-z0-9-]+\.)*kech-ward-frontend\.pages\.dev$/;

function isAllowedOrigin(origin: string, configured: string | undefined): boolean {
  const extraOrigins = (configured ?? "")
    .split(",")
    .map((item: string) => item.trim())
    .filter(Boolean);

  const allowed = [PRODUCTION_ORIGIN, ...defaultOrigins, ...extraOrigins];
  return allowed.includes(origin) || PAGES_ORIGIN_PATTERN.test(origin);
}

app.use(
  "*",
  cors({
    origin: (origin, c) => {
      // No Origin header (curl/server-to-server): no restriction needed.
      if (!origin) return "*";
      return isAllowedOrigin(origin, c.env.CORS_ORIGIN) ? origin : null;
    },
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    exposeHeaders: ["Content-Type"],
    maxAge: 86400,
  }),
);

app.get("/", (c) => c.text("Medical Ward Management API"));

// One MongoDB client per request; closed when the request finishes.
app.use("/api/*", mongoMiddleware);

app.get("/api/health", async (c) => {
  try {
    // Read both secrets so a missing value is caught early.
    requireEnv(c.env, "JWT_SECRET");
    const mongo = c.get("mongo");
    if (!mongo) throw new Error("Missing environment variable: MONGODB_URI");

    await pingDatabase(mongo.db);

    return c.json({ ok: true });
  } catch (error) {
    console.error("Health check failed:", error);

    const message =
      error instanceof Error && error.message.startsWith("Missing environment variable")
        ? error.message
        : "Health check failed";

    return c.json({ ok: false, error: message }, 503);
  }
});

app.route("/api/auth", authRoutes);
app.route("/api/patients", patientRoutes);
app.route("/api/users", userRoutes);
app.route("/api/ai", aiRoutes);

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message || "Request failed" }, error.status);
  }

  // Malformed JSON reaches Hono's body parser as a SyntaxError.
  if (error instanceof SyntaxError) {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  console.error("Unhandled error:", error);
  return c.json({ error: "Internal server error" }, 500);
});

export default app;
