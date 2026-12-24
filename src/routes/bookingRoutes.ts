import { Router } from "express";
import {
  cancelBooking,
  createBooking,
  getMyBookings,
  getTechnicianBookings,
  updateBookingStatus,
} from "../controllers/bookingController.js";
import { verifyCustomer, verifyTechnician, verifyToken } from "../middlewares/auth.js";

const router = Router();

// Customer
router.post("/", verifyToken, verifyCustomer, createBooking);
router.get("/my", verifyToken, verifyCustomer, getMyBookings);
router.patch("/:id/cancel", verifyToken, verifyCustomer, cancelBooking);

// Technician (literal segments before any :id pattern)
router.get("/technician", verifyToken, verifyTechnician, getTechnicianBookings);
router.patch("/:id/status", verifyToken, verifyTechnician, updateBookingStatus);

export default router;
