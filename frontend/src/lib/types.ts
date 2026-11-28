export type Gender = 'male' | 'female' | 'other';
export type PatientStatus = 'admitted' | 'discharged';
export type TreatmentType = 'medication' | 'procedure' | 'observation' | 'other';
export type TreatmentStatus = 'scheduled' | 'given' | 'cancelled';

export type Treatment = {
  id: string;
  type: TreatmentType;
  name: string;
  dose: string | null;
  frequency: string | null;
  route: string | null;
  notes: string | null;
  status: TreatmentStatus;
  givenAt: string | null;
  recordedBy: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
};

export type Patient = {
  id: string;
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
  admittedAt: string;
  dischargedAt: string | null;
  treatments: Treatment[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type PatientSummary = Omit<
  Patient,
  'treatments' | 'contact' | 'address' | 'createdBy'
> & {
  treatmentCount: number;
};

export type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type PatientListResponse = {
  patients: PatientSummary[];
  pagination: Pagination;
};

export type PatientResponse = { patient: Patient };
export type TreatmentResponse = { treatment: Treatment };
export type TreatmentsResponse = {
  patient: { id: string; mrn: string; name: string };
  treatments: Treatment[];
};

export type PatientInput = {
  name: string;
  age: number;
  gender: Gender;
  contact?: string;
  address?: string;
  ward: string;
  bed: string;
  diagnosis: string;
};

export type PatientUpdate = Partial<PatientInput & { status: PatientStatus }>;

export type TreatmentInput = {
  type: TreatmentType;
  name: string;
  dose?: string;
  frequency?: string;
  route?: string;
  notes?: string;
  status?: TreatmentStatus;
  givenAt?: string;
};

export type TreatmentUpdate = Partial<TreatmentInput>;
