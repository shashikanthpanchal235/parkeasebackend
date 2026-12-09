import mongoose from "mongoose";
import { env } from "./env.js";

let memoryServer: { stop: () => Promise<unknown> } | null = null;
let hasTransactions = false;

export function supportsTransactions(): boolean {
  return hasTransactions;
}

export async function connectDB(): Promise<void> {
  let uri = env.mongodbUri;

  if (env.useInMemoryDb) {
    const { MongoMemoryReplSet } = await import("mongodb-memory-server");
    const replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    memoryServer = replSet;
    uri = replSet.getUri("parkease");
    hasTransactions = true;
    console.log("[DB] Started in-memory MongoDB ReplicaSet for local development");
  }

  await mongoose.connect(uri);

  if (!env.useInMemoryDb) {
    try {
      const admin = mongoose.connection.db?.admin();
      const info = await admin?.command({ hello: 1 });
      hasTransactions = Boolean(info?.setName || info?.msg === "isdbgrid");
    } catch {
      hasTransactions = false;
    }
  }

  console.log(`[DB] Connected to MongoDB (${mongoose.connection.name})`);
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
