import type { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { ObjectId, type UpdateFilter } from "mongodb";
import { requireAuth, requireAdmin, type AppEnv } from "../auth";
import {
  getPatientsCollection,
  serializeTreatment,
  type PatientDocument,
  type TreatmentDocument,
} from "../patients";
import { validationError } from "../validation";
import type { Context } from "hono";

const treatmentCreateSchema = z.object({
  type: z.enum(["medication", "procedure", "observation", "other"], {
    error: "Type must be medication, procedure, observation, or other",
  }),
  name: z
    .string({ error: "Treatment name is required" })
    .trim()
    .min(1, "Treatment name is required")
    .max(100, "Treatment name is too long (maximum 100 characters)"),
  dose: z.string().trim().max(50, "Dose is too long (maximum 50 characters)").optional(),
  frequency: z.string().trim().max(50, "Frequency is too long (maximum 50 characters)").optional(),
  route: z.string().trim().max(30, "Route is too long (maximum 30 characters)").optional(),
  notes: z.string().trim().max(500, "Notes are too long (maximum 500 characters)").optional(),
  status: z.enum(["scheduled", "given", "cancelled"], {
    error: "Status must be scheduled, given, or cancelled",
  }).optional(),
  givenAt: z.coerce.date({ error: "Given time must be a valid date" }).optional(),
});

const treatmentUpdateSchema = treatmentCreateSchema.partial();

const treatmentListQuerySchema = z.object({
  status: z.enum(["scheduled", "given", "cancelled"], {
    error: "Status filter must be scheduled, given, or cancelled",
  }).optional(),
});

function parseId(value: string): ObjectId | null {
  return /^[a-f0-9]{24}$/i.test(value) ? new ObjectId(value) : null;
}

function toNullable(value: string | undefined): string | null {
  return value && value.trim() !== "" ? value : null;
}

/**
 * Registers the treatment chart routes on the patients router.
 *
 *   GET    /api/patients/:patientId/treatments
 *   POST   /api/patients/:patientId/treatments
 *   GET    /api/patients/:patientId/treatments/:treatmentId
 *   PATCH  /api/patients/:patientId/treatments/:treatmentId
 *   DELETE /api/patients/:patientId/treatments/:treatmentId  (admin only)
 */
export function registerTreatmentRoutes(app: Hono<AppEnv>): void {
  app.get(
    "/:patientId/treatments",
    requireAuth,
    zValidator("query", treatmentListQuerySchema, (result, c) => {
      if (!result.success) return validationError(c, result.error);
    }),
    async (c) => {
      const patientId = parseId(c.req.param("patientId"));
      if (!patientId) return c.json({ error: "Invalid patient id" }, 400);

      const patients = await getPatientsCollection(c.get("mongo").db);
      const patient = await patients.findOne(
        { _id: patientId },
        { projection: { name: 1, mrn: 1, treatments: 1 } },
      );
      if (!patient) return c.json({ error: "Patient not found" }, 404);

      const status = c.req.valid("query").status;
      const treatments = status
        ? patient.treatments.filter((treatment) => treatment.status === status)
        : patient.treatments;

      return c.json({
        patient: { id: patientId.toString(), mrn: patient.mrn, name: patient.name },
        treatments: treatments.map(serializeTreatment),
      });
    },
  );

  app.post(
    "/:patientId/treatments",
    requireAuth,
    zValidator("json", treatmentCreateSchema, (result, c) => {
      if (!result.success) return validationError(c, result.error);
    }),
    async (c) => {
      const patientId = parseId(c.req.param("patientId"));
      if (!patientId) return c.json({ error: "Invalid patient id" }, 400);

      const body = c.req.valid("json");
      const now = new Date();
      const user = c.get("user");
      const treatmentId = new ObjectId();

      const treatment: TreatmentDocument = {
        _id: treatmentId,
        type: body.type,
        name: body.name,
        dose: toNullable(body.dose),
        frequency: toNullable(body.frequency),
        route: toNullable(body.route),
        notes: toNullable(body.notes),
        status: body.status ?? "scheduled",
        givenAt: body.givenAt ?? (body.status === "given" ? now : null),
        recordedBy: user.id,
        recordedByName: user.name,
        createdAt: now,
        updatedAt: now,
      };

      const patients = await getPatientsCollection(c.get("mongo").db);
      const updated = await patients.findOneAndUpdate(
        { _id: patientId },
        { $push: { treatments: treatment }, $set: { updatedAt: now } },
        { returnDocument: "after" },
      );

      if (!updated) return c.json({ error: "Patient not found" }, 404);

      const saved = updated.treatments.find((item) => item._id.equals(treatmentId));
      if (!saved) return c.json({ error: "Failed to save treatment" }, 500);

      return c.json({ treatment: serializeTreatment(saved) }, 201);
    },
  );

  app.get("/:patientId/treatments/:treatmentId", requireAuth, async (c) => {
    const patientId = parseId(c.req.param("patientId"));
    const treatmentId = parseId(c.req.param("treatmentId"));
    if (!patientId || !treatmentId) {
      return c.json({ error: "Invalid patient or treatment id. Expected 24-character hexadecimal ids." }, 400);
    }

    const patients = await getPatientsCollection(c.get("mongo").db);
    const patient = await patients.findOne(
      { _id: patientId, "treatments._id": treatmentId },
      { projection: { treatments: 1 } },
    );

    if (!patient) {
      const exists = await patients.countDocuments({ _id: patientId }, { limit: 1 });
      return exists
        ? c.json({ error: "Treatment not found" }, 404)
        : c.json({ error: "Patient not found" }, 404);
    }

    const treatment = patient.treatments.find((item) => item._id.equals(treatmentId));
    if (!treatment) return c.json({ error: "Treatment not found" }, 404);

    return c.json({ treatment: serializeTreatment(treatment) });
  });

  app.patch(
    "/:patientId/treatments/:treatmentId",
    requireAuth,
    zValidator("json", treatmentUpdateSchema, (result, c) => {
      if (!result.success) return validationError(c, result.error);
    }),
    async (c) => {
      const patientId = parseId(c.req.param("patientId"));
      const treatmentId = parseId(c.req.param("treatmentId"));
      if (!patientId || !treatmentId) {
        return c.json({ error: "Invalid patient or treatment id. Expected 24-character hexadecimal ids." }, 400);
      }

      const body = c.req.valid("json");
      if (Object.keys(body).length === 0) {
        return c.json({ error: "No fields to update" }, 400);
      }

      const now = new Date();
      const user = c.get("user");
      const setFields: Record<string, unknown> = {};

      for (const [key, value] of Object.entries(body)) {
        setFields[`treatments.$.${key}`] =
          key === "dose" || key === "frequency" || key === "route" || key === "notes"
            ? toNullable(value as string | undefined)
            : value;
      }

      // Marking a dose as given stamps the time unless one was supplied.
      if (body.status === "given" && body.givenAt === undefined) {
        setFields["treatments.$.givenAt"] = now;
      }

      // Who last touched the chart is useful for a ward handover.
      setFields["treatments.$.recordedBy"] = user.id;
      setFields["treatments.$.recordedByName"] = user.name;
      setFields["treatments.$.updatedAt"] = now;

      const patients = await getPatientsCollection(c.get("mongo").db);
      const updated = await patients.findOneAndUpdate(
        { _id: patientId, "treatments._id": treatmentId },
        { $set: setFields } as UpdateFilter<PatientDocument>,
        { returnDocument: "after" },
      );

      // Always bump the patient's own timestamp, even for an embedded edit.
      if (updated) {
        await patients.updateOne({ _id: patientId }, { $set: { updatedAt: now } });
      } else {
        const exists = await patients.countDocuments({ _id: patientId }, { limit: 1 });
        return exists
          ? c.json({ error: "Treatment not found" }, 404)
          : c.json({ error: "Patient not found" }, 404);
      }

      const treatment = updated.treatments.find((item) => item._id.equals(treatmentId));
      if (!treatment) return c.json({ error: "Treatment not found" }, 404);

      return c.json({ treatment: serializeTreatment(treatment) });
    },
  );

  app.delete(
    "/:patientId/treatments/:treatmentId",
    requireAuth,
    requireAdmin,
    async (c) => {
      const patientId = parseId(c.req.param("patientId"));
      const treatmentId = parseId(c.req.param("treatmentId"));
      if (!patientId || !treatmentId) {
        return c.json({ error: "Invalid patient or treatment id. Expected 24-character hexadecimal ids." }, 400);
      }

      const patients = await getPatientsCollection(c.get("mongo").db);
      const updated = await patients.findOneAndUpdate(
        { _id: patientId, "treatments._id": treatmentId },
        {
          $pull: { treatments: { _id: treatmentId } },
          $set: { updatedAt: new Date() },
        } as unknown as UpdateFilter<PatientDocument>,
        { returnDocument: "after" },
      );

      if (!updated) {
        const exists = await patients.countDocuments({ _id: patientId }, { limit: 1 });
        return exists
          ? c.json({ error: "Treatment not found" }, 404)
          : c.json({ error: "Patient not found" }, 404);
      }

      return c.json({ ok: true });
    },
  );
}
