import dotenv from "dotenv";
import app from "./app.js";
import { connectDB } from "./config/db.js";

dotenv.config();

const PORT = Number(process.env.PORT ?? 5000);

async function start(): Promise<void> {
  if (process.env.MONGODB_URI) {
    try {
      await connectDB();
    } catch (err) {
      console.error("MongoDB connection failed:", err);
    }
  } else {
    console.warn("MONGODB_URI not set — skipping MongoDB connection");
  }

  app.listen(PORT, () => {
    console.log(`FixMate server listening on http://localhost:${PORT}`);
  });
}

// Only start the HTTP listener when run directly (local dev / node dist/index.js).
// On Vercel serverless the app is imported and served as a handler.
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("index.ts") ||
    process.argv[1].endsWith("index.js"));

if (isDirectRun && !process.env.VERCEL) {
  void start();
}

export default app;
