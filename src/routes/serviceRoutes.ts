import { Router } from "express";
import {
  createService,
  deleteService,
  getMyServices,
  getServiceById,
  getServices,
  toggleServiceAvailability,
  updateService,
} from "../controllers/serviceController.js";
import { verifyTechnician, verifyToken } from "../middlewares/auth.js";

const router = Router();

// Public
router.get("/", getServices);

// Technician-protected (registered before /:id so "my" is not treated as an id)
router.get("/my", verifyToken, verifyTechnician, getMyServices);
router.post("/", verifyToken, verifyTechnician, createService);
router.patch("/:id", verifyToken, verifyTechnician, updateService);
router.patch("/:id/availability", verifyToken, verifyTechnician, toggleServiceAvailability);
router.delete("/:id", verifyToken, verifyTechnician, deleteService);

router.get("/:id", getServiceById);

export default router;
