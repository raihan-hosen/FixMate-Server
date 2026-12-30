import cors from "cors";
import express from "express";
import { connectDB } from "./config/db.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import { handleStripeWebhook } from "./controllers/paymentController.js";
import serviceRoutes from "./routes/serviceRoutes.js";
import userRoutes from "./routes/userRoutes.js";

const app = express();

// Ensure MongoDB is connected before handling requests (required for serverless/Vercel).
app.use(async (_req, _res, next) => {
  try {
    if (process.env.MONGODB_URI) await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

// CLIENT_URL may contain a single origin or a comma-separated list of
// allowed origins (e.g. for local dev + production domain).
const CLIENT_URLS = (process.env.CLIENT_URL ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: CLIENT_URLS,
    credentials: true,
  }),
);
// Webhook must receive the raw body for signature verification — mount BEFORE express.json().
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), handleStripeWebhook);

app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api/services", serviceRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/users", userRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
