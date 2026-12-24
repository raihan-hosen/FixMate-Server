import { Router } from "express";
import { getMyProfile, updateMyProfile } from "../controllers/userController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = Router();

router.get("/me", verifyToken, getMyProfile);
router.patch("/profile", verifyToken, updateMyProfile);

export default router;
