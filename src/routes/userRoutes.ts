import { Router } from "express";
import { createProPlanCheckout, getMyProfile, updateMyProfile } from "../controllers/userController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = Router();

router.get("/me", verifyToken, getMyProfile);
router.patch("/profile", verifyToken, updateMyProfile);
router.post("/plan", verifyToken, createProPlanCheckout);

export default router;
