import { Router } from "express";
import {
  createCheckoutSession,
  getMyPayments,
  getPaymentInvoice,
  verifyPayment,
} from "../controllers/paymentController.js";
import { verifyCustomer, verifyToken } from "../middlewares/auth.js";

const router = Router();

// NOTE: POST /webhook is mounted in app.ts with a raw body parser BEFORE
// express.json() — it is intentionally not part of this JSON router.
router.post("/create-checkout-session", verifyToken, verifyCustomer, createCheckoutSession);
router.get("/verify", verifyToken, verifyCustomer, verifyPayment);
router.get("/my", verifyToken, verifyCustomer, getMyPayments);
router.get("/invoice/:id", verifyToken, verifyCustomer, getPaymentInvoice);

export default router;
