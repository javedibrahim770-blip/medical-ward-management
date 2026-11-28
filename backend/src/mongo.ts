import { createMiddleware } from "hono/factory";
import { createMongoClient, DATABASE_NAME, type MongoResources } from "./db";
import type { AppEnv } from "./auth";

/**
 * Gives every request its own MongoDB client and closes it afterwards.
 * This is required on Cloudflare Workers: a client created in request A
 * cannot be reused by request B.
 */
export const mongoMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const uri = c.env.MONGODB_URI;
  if (!uri || uri.trim() === "") {
    // Let routes report a clear missing-env error themselves.
    await next();
    return;
  }

  const client = createMongoClient(uri);
  const resources: MongoResources = { client, db: client.db(DATABASE_NAME) };
  c.set("mongo", resources);

  try {
    await next();
  } finally {
    const close = client.close().catch((error) => {
      console.error("MongoDB close failed:", error);
    });

    // Hono's executionCtx getter throws in the local Node runner, so probe it.
    let executionCtx: { waitUntil: (promise: Promise<unknown>) => void } | undefined;
    try {
      executionCtx = c.executionCtx;
    } catch {
      executionCtx = undefined;
    }

    if (executionCtx) {
      executionCtx.waitUntil(close);
    } else {
      await close;
    }
  }
});
