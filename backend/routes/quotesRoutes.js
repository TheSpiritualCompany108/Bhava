import express from "express";
import { getLiveQuotes, getShareCardImage, getSharePage } from "../controllers/quoteController.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();

// Public endpoint to get the quotes to rotate through on the homepage
// GET /api/quotes/active
router.get("/active", getLiveQuotes);

// Public share links (WhatsApp / Facebook / X link previews).
// Rendering the card image costs CPU, so cap it per IP.
const shareLimit = createRateLimiter({
  name: "quote_share",
  windowMs: 5 * 60 * 1000,
  max: 120,
  useDatabase: false,
  message: "Too many share requests. Please try again shortly.",
});

// GET /api/quotes/share?t=<quote text>&r=<reference>   (quotes not saved in the DB)
router.get("/share", shareLimit, getSharePage);
// GET /api/quotes/share-card.png?t=...&r=...
router.get("/share-card.png", shareLimit, getShareCardImage);
// GET /api/quotes/share/:id  and  /share/:id/card.png   (saved quotes — short link)
router.get("/share/:id", shareLimit, getSharePage);
router.get("/share/:id/card.png", shareLimit, getShareCardImage);

export default router;
