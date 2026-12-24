import { Router } from "express";
import { cancelBooking, createBooking, getMyBookings } from "../controllers/bookingController.js";
import { verifyCustomer, verifyToken } from "../middlewares/auth.js";

const router = Router();

// Customer
router.post("/", verifyToken, verifyCustomer, createBooking);
router.get("/my", verifyToken, verifyCustomer, getMyBookings);
router.patch("/:id/cancel", verifyToken, verifyCustomer, cancelBooking);

export default router;
