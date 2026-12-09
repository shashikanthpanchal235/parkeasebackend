import { connectDB, disconnectDB } from "../config/db.js";
import { seedDatabase } from "./seedDatabase.js";

async function run() {
  try {
    await connectDB();
    await seedDatabase({ ifEmpty: false });
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error("[Seed] Failed:", err);
    process.exit(1);
  }
}

run();
