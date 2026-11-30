import express from "express";
import { getDailyHoroscope, getMonthHoroscope } from "../controllers/horoscopeController.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();
const horoscopeLimit = createRateLimiter({
  name: "horoscope_read",
  windowMs: 60 * 1000,
  max: 60,
  useDatabase: false,
  message: "Too many horoscope requests. Please slow down.",
});

// Public endpoint for the Daily Horoscope page
// GET /api/horoscope/daily?sign=aries
router.get("/daily", horoscopeLimit, getDailyHoroscope);

// Full-month calendar grid for the date picker
// GET /api/horoscope/month?sign=aries&month=2026-09
router.get("/month", horoscopeLimit, getMonthHoroscope);

export default router;
