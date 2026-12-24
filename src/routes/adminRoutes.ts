import { Router } from "express";
import {
  getAdminBookings,
  getAdminPayments,
  getAdminServices,
  getAdminStats,
  getAllUsers,
  updateServiceApproval,
  updateUserRole,
} from "../controllers/adminController.js";
import { verifyAdmin, verifyToken } from "../middlewares/auth.js";

const router = Router();

// All admin routes require a valid JWT with the admin role.
router.use(verifyToken, verifyAdmin);

router.get("/stats", getAdminStats);
router.get("/users", getAllUsers);
router.patch("/users/:id/role", updateUserRole);
router.get("/services", getAdminServices);
router.patch("/services/:id/approval", updateServiceApproval);
router.get("/bookings", getAdminBookings);
router.get("/payments", getAdminPayments);

export default router;
