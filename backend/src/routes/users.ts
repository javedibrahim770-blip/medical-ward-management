import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { ObjectId } from "mongodb";
import { requireAuth, requireAdmin, type AppEnv } from "../auth";
import { getUsersCollection, serializeUser, userStatus } from "../users";
import { validationError } from "../validation";

const statusSchema = z.object({
  // "active" approves a pending account.
  // "rejected" deletes a pending account (it never becomes active).
  status: z.enum(["active", "rejected"], {
    error: "Status must be 'active' (approve) or 'rejected' (remove).",
  }),
});

const users = new Hono<AppEnv>();

/** GET /api/users - admin-only list of all accounts, without passwordHash. */
users.get("/", requireAuth, requireAdmin, async (c) => {
  const collection = await getUsersCollection(c.get("mongo").db);
  const rows = await collection
    .find({}, { projection: { passwordHash: 0 }, sort: { createdAt: 1 } })
    .toArray();

  return c.json({ users: rows.map(serializeUser) });
});

/**
 * PATCH /api/users/:id/status
 *
 * Body: { "status": "active" }   approves a pending user
 *       { "status": "rejected" } deletes a pending user
 */
users.patch(
  "/:id/status",
  requireAuth,
  requireAdmin,
  zValidator("json", statusSchema, (result, c) => {
    if (!result.success) return validationError(c, result.error);
  }),
  async (c) => {
    const id = c.req.param("id");
    if (!/^[a-f0-9]{24}$/i.test(id)) {
      return c.json(
        { error: "Invalid user id. Expected a 24-character hexadecimal id." },
        400,
      );
    }

    const collection = await getUsersCollection(c.get("mongo").db);
    const objectId = new ObjectId(id);
    const user = await collection.findOne({ _id: objectId });
    if (!user) return c.json({ error: "User not found" }, 404);

    const { status } = c.req.valid("json");

    if (status === "active") {
      const updated = await collection.findOneAndUpdate(
        { _id: objectId },
        { $set: { status: "active", active: true, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
      if (!updated) return c.json({ error: "User not found" }, 404);
      return c.json({ user: serializeUser(updated) });
    }

    // Reject is only meaningful for a pending account.
    if (userStatus(user) !== "pending") {
      return c.json({ error: "Only pending users can be rejected" }, 400);
    }

    await collection.deleteOne({ _id: objectId });
    return c.json({ ok: true, deleted: true });
  },
);

export default users;
