import dotenv from "dotenv";
import { MongoClient, type Db } from "mongodb";
import {
  COLLECTIONS,
  type Booking,
  type Payment,
  type Service,
  type User,
} from "../types/models.js";

dotenv.config();

export { COLLECTIONS };

let client: MongoClient | null = null;
let db: Db | null = null;
let connectPromise: Promise<Db> | null = null;

export function getDbName(): string {
  return process.env.DB_NAME ?? "fixmate";
}

/** Connect to MongoDB (cached). Logs success clearly. */
export async function connectDB(): Promise<Db> {
  if (db) return db;
  if (connectPromise) return connectPromise;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set (see server/.env.example)");
  }

  connectPromise = (async () => {
    client = new MongoClient(uri);
    await client.connect();
    db = client.db(getDbName());
    console.log(`✅ MongoDB connected successfully (database: ${db.databaseName})`);
    await ensureIndexes(db);
    return db;
  })();

  try {
    return await connectPromise;
  } catch (err) {
    connectPromise = null;
    client = null;
    db = null;
    throw err;
  }
}

export async function disconnectDB(): Promise<void> {
  await client?.close();
  client = null;
  db = null;
  connectPromise = null;
}

/** Idempotent index setup. */
export async function ensureIndexes(targetDb: Db = getDb()): Promise<void> {
  await targetDb.collection<Payment>(COLLECTIONS.PAYMENTS).createIndex(
    { stripeSessionId: 1 },
    { unique: true, name: "stripeSessionId_unique" },
  );
}

export function getDb(): Db {
  if (!db) throw new Error("MongoDB not connected yet — call connectDB() first");
  return db;
}

// ----- Collection getters -------------------------------------------------

export function getUserCollection() {
  return getDb().collection<User>(COLLECTIONS.USERS);
}
/** Alias matching the app-data naming used elsewhere. */
export const getUsersCollection = getUserCollection;

export function getServicesCollection() {
  return getDb().collection<Service>(COLLECTIONS.SERVICES);
}

export function getBookingsCollection() {
  return getDb().collection<Booking>(COLLECTIONS.BOOKINGS);
}

export function getPaymentsCollection() {
  return getDb().collection<Payment>(COLLECTIONS.PAYMENTS);
}
