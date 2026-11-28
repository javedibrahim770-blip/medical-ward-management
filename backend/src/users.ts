import type { Collection, Db, WithId } from "mongodb";

export type Role = "admin" | "staff";
export type UserStatus = "active" | "pending";

export type UserDocument = {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  active: boolean;
  /** Older accounts without this field are treated as active. */
  status?: UserStatus;
  createdAt: Date;
  updatedAt: Date;
};

const USERS_COLLECTION = "users";

/** Treats legacy users with no status field as active. */
export function userStatus(user: Pick<UserDocument, "status">): UserStatus {
  return user.status ?? "active";
}

/**
 * Creates the unique email index once per process/isolate.
 * The unique index is what actually prevents duplicate accounts,
 * including when two signup requests arrive at the same moment.
 */
let indexPromise: Promise<string> | null = null;

async function ensureUserIndexes(db: Db): Promise<void> {
  if (!indexPromise) {
    indexPromise = db
      .collection<UserDocument>(USERS_COLLECTION)
      .createIndex({ email: 1 }, { unique: true, name: "email_unique" })
      .catch((error) => {
        indexPromise = null;
        throw error;
      });
  }

  await indexPromise;
}

export async function getUsersCollection(db: Db): Promise<Collection<UserDocument>> {
  await ensureUserIndexes(db);
  return db.collection<UserDocument>(USERS_COLLECTION);
}

/** Removes passwordHash before a user document is sent to the client. */
export function serializeUser(user: WithId<UserDocument>) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    status: userStatus(user),
    createdAt: user.createdAt,
  };
}
