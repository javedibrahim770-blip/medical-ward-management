import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { sign, verify } from "hono/jwt";
import { ObjectId, type WithId } from "mongodb";
import type { MongoResources } from "./db";
import { requireEnv, type Bindings } from "./env";
import { getUsersCollection, userStatus, type Role, type UserDocument } from "./users";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    user: AuthUser;
    mongo: MongoResources;
  };
};

export const TOKEN_TTL_SECONDS = 8 * 60 * 60; // 8 hours

export async function signToken(
  user: WithId<UserDocument>,
  secret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return sign(
    {
      sub: user._id.toString(),
      role: user.role,
      name: user.name,
      email: user.email,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    },
    secret,
    "HS256",
  );
}

function readBearerToken(c: Context<AppEnv>): string | null {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) return null;

  const token = header.slice("Bearer ".length).trim();
  return token || null;
}

/**
 * Verifies the JWT and reloads the user from MongoDB.
 * Reloading means a deactivated account stops working immediately,
 * even if its token has not expired yet.
 */
export async function authenticate(c: Context<AppEnv>): Promise<AuthUser | null> {
  const token = readBearerToken(c);
  if (!token) return null;

  const secret = requireEnv(c.env, "JWT_SECRET");

  let subject: unknown;
  try {
    const payload = await verify(token, secret, "HS256");
    subject = payload.sub;
  } catch {
    return null;
  }

  const id = typeof subject === "string" ? subject : "";
  if (!ObjectId.isValid(id)) return null;

  const users = await getUsersCollection(c.get("mongo").db);
  const user = await users.findOne({ _id: new ObjectId(id) });

  if (!user || !user.active || userStatus(user) === "pending") return null;

  return {
    id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

/** Protects a route: requires a valid, active user. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const user = await authenticate(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  c.set("user", user);
  await next();
});

/** Protects an admin-only route. Use after requireAuth. */
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  if (user.role !== "admin") return c.json({ error: "Forbidden" }, 403);

  await next();
});
