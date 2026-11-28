import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { MongoServerError, ObjectId, type Filter, type UpdateFilter } from "mongodb";
import { requireAuth, requireAdmin, type AppEnv } from "../auth";
import {
  getPatientsCollection,
  nextMrn,
  serializePatient,
  serializePatientSummary,
  type PatientDocument,
} from "../patients";
import { validationError } from "../validation";
import { registerTreatmentRoutes } from "./treatments";

const patientCreateSchema = z.object({
  name: z
    .string({ error: "Name is required" })
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name is too long (maximum 100 characters)"),
  age: z.coerce
    .number({ error: "Age must be a number" })
    .int("Age must be a whole number")
    .min(0, "Age cannot be negative")
    .max(150, "Age cannot be greater than 150"),
  gender: z.enum(["male", "female", "other"], {
    error: "Gender must be male, female, or other",
  }),
  contact: z.string().trim().max(30, "Contact is too long (maximum 30 characters)").optional(),
  address: z.string().trim().max(200, "Address is too long (maximum 200 characters)").optional(),
  ward: z
    .string({ error: "Ward is required" })
    .trim()
    .min(1, "Ward is required")
    .max(50, "Ward is too long (maximum 50 characters)"),
  bed: z
    .string({ error: "Bed is required" })
    .trim()
    .min(1, "Bed is required")
    .max(20, "Bed is too long (maximum 20 characters)"),
  diagnosis: z
    .string({ error: "Diagnosis is required" })
    .trim()
    .min(1, "Diagnosis is required")
    .max(300, "Diagnosis is too long (maximum 300 characters)"),
  admittedAt: z.coerce.date({ error: "Admission date must be a valid date" }).optional(),
  status: z.enum(["admitted", "discharged"], {
    error: "Status must be admitted or discharged",
  }).optional(),
});

const patientUpdateSchema = patientCreateSchema.partial();

const listQuerySchema = z.object({
  status: z.enum(["admitted", "discharged"], {
    error: "Status filter must be admitted or discharged",
  }).optional(),
  ward: z.string().trim().max(50, "Ward filter is too long (maximum 50 characters)").optional(),
  q: z.string().trim().max(100, "Search text is too long (maximum 100 characters)").optional(),
  page: z.coerce
    .number({ error: "Page must be a number" })
    .int("Page must be a whole number")
    .min(1, "Page must be 1 or greater")
    .default(1),
  limit: z.coerce
    .number({ error: "Limit must be a number" })
    .int("Limit must be a whole number")
    .min(1, "Limit must be at least 1")
    .max(100, "Limit cannot be greater than 100")
    .default(20),
});

function parseId(value: string): ObjectId | null {
  return /^[a-f0-9]{24}$/i.test(value) ? new ObjectId(value) : null;
}


function toNullable(value: string | undefined): string | null {
  return value && value.trim() !== "" ? value : null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const patientRoutes = new Hono<AppEnv>();

/**
 * GET /api/patients
 * Supports ?status=admitted&ward=Ward%20A&q=name-or-mrn&page=1&limit=20
 */
patientRoutes.get(
  "/",
  requireAuth,
  zValidator("query", listQuerySchema, (result, c) => {
    if (!result.success) return validationError(c, result.error);
  }),
  async (c) => {
    const { status, ward, q, page, limit } = c.req.valid("query");

    const filter: Filter<PatientDocument> = {};
    if (status) filter.status = status;
    if (ward) filter.ward = ward;
    if (q) {
      const pattern = escapeRegex(q);
      filter.$or = [
        { name: { $regex: pattern, $options: "i" } },
        { mrn: { $regex: pattern, $options: "i" } },
      ];
    }

    const patients = await getPatientsCollection(c.get("mongo").db);
    const [rows, total] = await Promise.all([
      patients
        .find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      patients.countDocuments(filter),
    ]);

    return c.json({
      patients: rows.map(serializePatientSummary),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  },
);

/** POST /api/patients - any authenticated staff may admit a patient. */
patientRoutes.post(
  "/",
  requireAuth,
  zValidator("json", patientCreateSchema, (result, c) => {
    if (!result.success) return validationError(c, result.error);
  }),
  async (c) => {
    const body = c.req.valid("json");
    const patients = await getPatientsCollection(c.get("mongo").db);
    const now = new Date();
    const user = c.get("user");
    const status = body.status ?? "admitted";

    // The unique mrn index is the real guard; retry if a number was taken
    // between reading the last one and inserting.
    let created: PatientDocument & { _id: ObjectId } | null = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const mrn = await nextMrn(patients);

      try {
        const result = await patients.insertOne({
          mrn,
          name: body.name,
          age: body.age,
          gender: body.gender,
          contact: toNullable(body.contact),
          address: toNullable(body.address),
          ward: body.ward,
          bed: body.bed,
          diagnosis: body.diagnosis,
          status,
          admittedAt: body.admittedAt ?? now,
          dischargedAt: status === "discharged" ? now : null,
          treatments: [],
          createdBy: user.id,
          createdAt: now,
          updatedAt: now,
        });

        created = await patients.findOne({ _id: result.insertedId });
        break;
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) continue;
        throw error;
      }
    }

    if (!created) {
      return c.json({ error: "Could not allocate a record number, please retry" }, 503);
    }

    return c.json({ patient: serializePatient(created) }, 201);
  },
);

/** GET /api/patients/:id - includes the embedded treatment chart. */
patientRoutes.get("/:id", requireAuth, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return c.json(
      { error: "Invalid patient id. Expected a 24-character hexadecimal id." },
      400,
    );

  const patients = await getPatientsCollection(c.get("mongo").db);
  const patient = await patients.findOne({ _id: id });
  if (!patient) return c.json({ error: "Patient not found" }, 404);

  return c.json({ patient: serializePatient(patient) });
});

/** PATCH /api/patients/:id */
patientRoutes.patch(
  "/:id",
  requireAuth,
  zValidator("json", patientUpdateSchema, (result, c) => {
    if (!result.success) return validationError(c, result.error);
  }),
  async (c) => {
    const id = parseId(c.req.param("id"));
    if (!id) return c.json(
      { error: "Invalid patient id. Expected a 24-character hexadecimal id." },
      400,
    );

    const body = c.req.valid("json");
    if (Object.keys(body).length === 0) {
      return c.json({ error: "No fields to update" }, 400);
    }

    const patients = await getPatientsCollection(c.get("mongo").db);
    const existing = await patients.findOne({ _id: id });
    if (!existing) return c.json({ error: "Patient not found" }, 404);

    const now = new Date();
    const changes: Record<string, unknown> = { ...body, updatedAt: now };

    if ("contact" in body) changes.contact = toNullable(body.contact);
    if ("address" in body) changes.address = toNullable(body.address);

    // Discharge is a status change, not a delete. Keep the timestamps in sync.
    if (body.status === "discharged" && existing.status !== "discharged") {
      changes.dischargedAt = now;
    }
    if (body.status === "admitted" && existing.status !== "admitted") {
      changes.dischargedAt = null;
    }

    const updated = await patients.findOneAndUpdate(
      { _id: id },
      { $set: changes } as UpdateFilter<PatientDocument>,
      { returnDocument: "after" },
    );
    if (!updated) return c.json({ error: "Patient not found" }, 404);

    return c.json({ patient: serializePatient(updated) });
  },
);

/** POST /api/patients/:id/discharge - convenience status change. */
patientRoutes.post("/:id/discharge", requireAuth, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return c.json(
      { error: "Invalid patient id. Expected a 24-character hexadecimal id." },
      400,
    );

  const patients = await getPatientsCollection(c.get("mongo").db);
  const now = new Date();
  const updated = await patients.findOneAndUpdate(
    { _id: id },
    { $set: { status: "discharged", dischargedAt: now, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!updated) return c.json({ error: "Patient not found" }, 404);

  return c.json({ patient: serializePatient(updated) });
});

/** DELETE /api/patients/:id - admin-only hard delete. */
patientRoutes.delete("/:id", requireAuth, requireAdmin, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return c.json(
      { error: "Invalid patient id. Expected a 24-character hexadecimal id." },
      400,
    );

  const patients = await getPatientsCollection(c.get("mongo").db);
  const result = await patients.deleteOne({ _id: id });
  if (result.deletedCount === 0) return c.json({ error: "Patient not found" }, 404);

  return c.json({ ok: true });
});

registerTreatmentRoutes(patientRoutes);

export default patientRoutes;
