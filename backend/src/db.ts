import { MongoClient, type Db } from "mongodb";

export const DATABASE_NAME = "ward_management";

export type MongoResources = {
  client: MongoClient;
  db: Db;
};

/**
 * Cloudflare Workers does not allow I/O objects (sockets/streams) created in
 * one request to be used by another request. A module-level cached client
 * therefore fails intermittently. We create one client per request instead
 * and close it when the request finishes (see src/mongo.ts).
 */
export function createMongoClient(uri: string): MongoClient {
  return new MongoClient(uri, {
    appName: "kech-ward-backend",
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 8000,
  });
}

/** Sends a lightweight ping to confirm Atlas is reachable. */
export async function pingDatabase(db: Db): Promise<void> {
  await db.command({ ping: 1 });
}
