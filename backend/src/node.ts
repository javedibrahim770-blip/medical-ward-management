import { serve } from "@hono/node-server";
import { config } from "dotenv";
import app from "./index";
import type { Bindings } from "./env";

// Local development only. Cloudflare Workers reads .dev.vars itself.
// This file is never bundled into the deployed Worker.
config({ path: ".dev.vars", quiet: true });

const env: Bindings = {
  MONGODB_URI: process.env.MONGODB_URI ?? "",
  JWT_SECRET: process.env.JWT_SECRET ?? "",
  // Workers AI is only available on Cloudflare. Keep it undefined locally
  // so /api/ai/ward-summary exercises its fallback path.
  CORS_ORIGIN: process.env.CORS_ORIGIN,
};

const port = Number(process.env.PORT ?? 8787);

serve(
  {
    fetch: (request) => app.fetch(request, env),
    port,
  },
  (info) => {
    console.log(`API listening on http://127.0.0.1:${info.port}`);
  },
);
