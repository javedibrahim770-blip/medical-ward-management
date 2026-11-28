import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { MongoServerError } from "mongodb";
import { hashPassword, verifyPassword } from "../password";
import { authenticate, requireAuth, signToken, type AppEnv } from "../auth";
import { requireEnv } from "../env";
import {
  getUsersCollection,
  serializeUser,
  userStatus,
  type Role,
  type UserStatus,
} from "../users";
import { validationError } from "../validation";

const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(254, "Email is too long"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    // bcrypt only uses the first 72 bytes, so we reject longer input.
    .max(72, "Password must be at most 72 characters"),
  role: z.enum(["admin", "staff"]).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const auth = new Hono<AppEnv>();

/**
 * POST /api/auth/signup
 *
 * - Empty database: first account becomes an active admin (bootstrap).
 * - Authenticated admin: may create an active staff/admin directly.
 * - Everyone else: public self-signup as pending staff, awaiting approval.
 */
auth.post(
  "/signup",
  zValidator("json", signupSchema, (result, c) => {
    if (!result.success) return validationError(c, result.error);
  }),
  async (c) => {
    const body = c.req.valid("json");
    const users = await getUsersCollection(c.get("mongo").db);

    const isFirstUser = (await users.estimatedDocumentCount()) === 0;
    const actor = isFirstUser ? null : await authenticate(c);
    const actorIsAdmin = actor?.role === "admin";

    let role: Role;
    let status: UserStatus;

    if (isFirstUser) {
      role = "admin";
      status = "active";
    } else if (actorIsAdmin) {
      role = body.role ?? "staff";
      status = "active";
    } else {
      role = "staff";
      status = "pending";
    }

    const now = new Date();
    const email = body.email.toLowerCase();
    const passwordHash = await hashPassword(body.password);

    try {
      const result = await users.insertOne({
        name: body.name,
        email,
        passwordHash,
        role,
        active: true,
        status,
        createdAt: now,
        updatedAt: now,
      });

      const user = await users.findOne({ _id: result.insertedId });
      if (!user) return c.json({ error: "Failed to create account" }, 500);

      return c.json({ user: serializeUser(user) }, 201);
    } catch (error) {
      // The unique email index rejects duplicates, even under concurrent signups.
      if (error instanceof MongoServerError && error.code === 11000) {
        return c.json({ error: "Email already registered" }, 409);
      }
      throw error;
    }
  },
);

/** POST /api/auth/login */
auth.post(
  "/login",
  zValidator("json", loginSchema, (result, c) => {
    if (!result.success) return validationError(c, result.error);
  }),
  async (c) => {
    const body = c.req.valid("json");
    const users = await getUsersCollection(c.get("mongo").db);
    const user = await users.findOne({ email: body.email.toLowerCase() });

    // Same message for "no user" and "wrong password" to avoid account discovery.
    if (!user || !user.active) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    const result = await verifyPassword(body.password, user.passwordHash);

    if (!result.ok) {
      if (result.legacyBcrypt) {
        return c.json(
          {
            error:
              "This account uses an outdated password format. Ask an admin to migrate it or create a new account.",
          },
          403,
        );
      }
      return c.json({ error: "Invalid email or password" }, 401);
    }

    // Refresh a hash if its iteration count is ever increased.
    if (result.rehash) {
      await users.updateOne(
        { _id: user._id },
        { $set: { passwordHash: result.rehash, updatedAt: new Date() } },
      );
    }

    if (userStatus(user) === "pending") {
      return c.json({ error: "Your account is pending admin approval." }, 403);
    }

    const token = await signToken(user, requireEnv(c.env, "JWT_SECRET"));
    return c.json({ token, user: serializeUser(user) });
  },
);

/** GET /api/auth/me - protected example route. */
auth.get("/me", requireAuth, (c) => c.json({ user: c.get("user") }));

export default auth;
