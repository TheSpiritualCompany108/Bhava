import express from "express";
import { generateKundli } from "../controllers/kundliController.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();
const kundliLimit = createRateLimiter({
  name: "kundli_gen",
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many Kundli requests. Please try again in a few minutes.",
});

// Public endpoint for the Kundli Generator page
// POST /api/kundli/generate { fullName, dob: "YYYY-MM-DD", time: "HH:mm", placeOfBirth }
router.post("/generate", kundliLimit, generateKundli);

export default router;
