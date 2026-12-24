import { Router } from "express";
import { getServiceById, getServices } from "../controllers/serviceController.js";

const router = Router();

// Public
router.get("/", getServices);
router.get("/:id", getServiceById);

export default router;
