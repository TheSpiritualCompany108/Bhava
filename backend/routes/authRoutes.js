import express from "express";
import {
  signup,
  login,
  googleLogin,
  getMe,
  updateMe,
  getAddresses,
  putAddresses,
  deleteAddress,
} from "../controllers/authController.js";
import { forgotPassword, verifyResetOtp, resetPassword } from "../controllers/passwordResetController.js";
import protect from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();
const FIFTEEN_MIN = 15 * 60 * 1000;
const signupLimit = createRateLimiter({ name: "auth_signup", windowMs: FIFTEEN_MIN, max: 10, message: "Too many signup attempts. Please try again in a few minutes." });
const loginLimit = createRateLimiter({ name: "auth_login", windowMs: FIFTEEN_MIN, max: 20, message: "Too many login attempts. Please try again in a few minutes." });
const googleLimit = createRateLimiter({ name: "auth_google", windowMs: FIFTEEN_MIN, max: 20, message: "Too many sign-in attempts. Please try again in a few minutes." });

router.post("/signup", signupLimit, signup);
router.post("/login", loginLimit, login);
router.post("/google", googleLimit, googleLogin);
router.post("/forgot-password", forgotPassword);
router.post("/verify-reset-otp", verifyResetOtp);
router.post("/reset-password", resetPassword);
router.get("/me", protect, getMe);
router.patch("/me", protect, updateMe);
router.get("/addresses", protect, getAddresses);
router.put("/addresses", protect, putAddresses);
router.delete("/addresses/:id", protect, deleteAddress);

export default router;
