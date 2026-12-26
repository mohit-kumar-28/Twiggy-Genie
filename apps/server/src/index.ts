import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { startOrderSimulator, stopOrderSimulator } from "./modules/simulator/orderSimulator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
  console.error("FATAL: DATABASE_URL is required in production.");
  process.exit(1);
}

const port = Number(process.env.PORT ?? 4000);
const app = createApp({ prisma });

const server = app.listen(port, "0.0.0.0", () => {
  console.log(`Twiggy Genie server listening on port ${port}`);
  startOrderSimulator(prisma);
});

function shutdown() {
  stopOrderSimulator();
  server.closeAllConnections?.();
  server.close(() => {
    void prisma.$disconnect();
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
