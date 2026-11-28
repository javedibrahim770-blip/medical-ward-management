import type { Collection, Db, ObjectId, WithId } from "mongodb";

export type Gender = "male" | "female" | "other";
export type PatientStatus = "admitted" | "discharged";
export type TreatmentType = "medication" | "procedure" | "observation" | "other";
export type TreatmentStatus = "scheduled" | "given" | "cancelled";

/**
 * Treatments are embedded inside the patient document on purpose:
 * the project is limited to two collections (users + patients).
 * Each treatment still gets its own _id so it can be addressed by URL.
 */
export type TreatmentDocument = {
  _id: ObjectId;
  type: TreatmentType;
  name: string;
  dose: string | null;
  frequency: string | null;
  route: string | null;
  notes: string | null;
  status: TreatmentStatus;
  givenAt: Date | null;
  recordedBy: string;
  recordedByName: string;
  createdAt: Date;
  updatedAt: Date;
};

export type PatientDocument = {
  /** Medical record number, auto-generated as KECH-YYYY-####. */
  mrn: string;
  name: string;
  age: number;
  gender: Gender;
  contact: string | null;
  address: string | null;
  ward: string;
  bed: string;
  diagnosis: string;
  status: PatientStatus;
  admittedAt: Date;
  dischargedAt: Date | null;
  treatments: TreatmentDocument[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const PATIENTS_COLLECTION = "patients";

/**
 * Indexes are created once per process/isolate.
 * mrn is unique so two patients can never share a medical record number.
 */
let indexPromise: Promise<string[]> | null = null;

async function ensurePatientIndexes(db: Db): Promise<void> {
  if (!indexPromise) {
    indexPromise = db
      .collection<PatientDocument>(PATIENTS_COLLECTION)
      .createIndexes([
        { key: { mrn: 1 }, name: "mrn_unique", unique: true },
        { key: { status: 1, ward: 1 }, name: "status_ward" },
        { key: { name: 1 }, name: "name_lookup" },
      ])
      .catch((error) => {
        indexPromise = null;
        throw error;
      });
  }

  await indexPromise;
}

export async function getPatientsCollection(db: Db): Promise<Collection<PatientDocument>> {
  await ensurePatientIndexes(db);
  return db.collection<PatientDocument>(PATIENTS_COLLECTION);
}

/**
 * Builds the next KECH-YYYY-#### number.
 *
 * The unique mrn index is the real guarantee. The create route retries when
 * two requests pick the same number at the same moment.
 */
export async function nextMrn(
  patients: Collection<PatientDocument>,
  year = new Date().getFullYear(),
): Promise<string> {
  const prefix = `KECH-${year}-`;
  const latest = await patients
    .find(
      { mrn: { $regex: `^${prefix}\\d+$` } },
      { projection: { mrn: 1 } },
    )
    .sort({ mrn: -1 })
    .limit(1)
    .toArray();

  const lastSequence = latest[0]
    ? Number.parseInt(latest[0].mrn.slice(prefix.length), 10)
    : 0;

  const nextSequence = Number.isFinite(lastSequence) ? lastSequence + 1 : 1;

  return `${prefix}${String(nextSequence).padStart(4, "0")}`;
}

export function serializeTreatment(treatment: TreatmentDocument) {
  return {
    id: treatment._id.toString(),
    type: treatment.type,
    name: treatment.name,
    dose: treatment.dose,
    frequency: treatment.frequency,
    route: treatment.route,
    notes: treatment.notes,
    status: treatment.status,
    givenAt: treatment.givenAt,
    recordedBy: treatment.recordedBy,
    recordedByName: treatment.recordedByName,
    createdAt: treatment.createdAt,
    updatedAt: treatment.updatedAt,
  };
}

/** Full patient, including the treatment chart. */
export function serializePatient(patient: WithId<PatientDocument>) {
  return {
    id: patient._id.toString(),
    mrn: patient.mrn,
    name: patient.name,
    age: patient.age,
    gender: patient.gender,
    contact: patient.contact,
    address: patient.address,
    ward: patient.ward,
    bed: patient.bed,
    diagnosis: patient.diagnosis,
    status: patient.status,
    admittedAt: patient.admittedAt,
    dischargedAt: patient.dischargedAt,
    treatments: patient.treatments.map(serializeTreatment),
    createdBy: patient.createdBy,
    createdAt: patient.createdAt,
    updatedAt: patient.updatedAt,
  };
}

/** Lightweight patient used in list responses (no treatment chart). */
export function serializePatientSummary(patient: WithId<PatientDocument>) {
  return {
    id: patient._id.toString(),
    mrn: patient.mrn,
    name: patient.name,
    age: patient.age,
    gender: patient.gender,
    ward: patient.ward,
    bed: patient.bed,
    diagnosis: patient.diagnosis,
    status: patient.status,
    admittedAt: patient.admittedAt,
    dischargedAt: patient.dischargedAt,
    treatmentCount: patient.treatments.length,
    updatedAt: patient.updatedAt,
  };
}
