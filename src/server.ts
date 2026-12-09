import http from "http";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp, getAllowedOrigins } from "./app.js";
import { initSocket } from "./sockets/index.js";
import { seedDatabase } from "./seed/seedDatabase.js";
import { startScheduler, stopScheduler } from "./services/schedulerService.js";

async function bootstrap() {
  await connectDB();

  if (env.useInMemoryDb) {
    await seedDatabase({ ifEmpty: true });
  }

  const app = createApp();
  const server = http.createServer(app);
  initSocket(server, getAllowedOrigins());
  startScheduler();

  server.listen(env.port, () => {
    console.log(`[Server] ParkEasy API listening on http://localhost:${env.port}`);
    console.log(`[Docs] Swagger UI at http://localhost:${env.port}/api/docs`);
  });

  const shutdown = async () => {
    stopScheduler();
    server.close();
    await disconnectDB();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error("[Server] Fatal startup error:", err);
  process.exit(1);
});
