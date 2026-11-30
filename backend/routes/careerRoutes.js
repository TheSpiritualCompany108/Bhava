import express from "express";
import protect, { adminOnly } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../utils/rateLimit.js";
import {
  submitApplication,
  getApplications,
  getApplicationById,
  updateApplicationStatus,
  deleteApplication,
} from "../controllers/careerController.js";

const router = express.Router();
const careerLimit = createRateLimiter({
  name: "career_submit",
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many applications submitted. Please try again later.",
});

// Public
router.post("/", careerLimit, submitApplication);

// Admin protected
router.get("/", protect, adminOnly, getApplications);
router.get("/:id", protect, adminOnly, getApplicationById);
router.patch("/:id/status", protect, adminOnly, updateApplicationStatus);
router.delete("/:id", protect, adminOnly, deleteApplication);

export default router;