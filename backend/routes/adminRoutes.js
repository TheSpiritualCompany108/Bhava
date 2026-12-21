import express from "express";
import multer from "multer";
import {
  createTile,
  listTiles,
  getTile,
  updateTile,
  deleteTile,
  toggleTileStatus,
  importTilesCsv,
  downloadSampleCsv,
} from "../controllers/tileController.js";
import {
  createQuote,
  listQuotes,
  getQuote,
  updateQuote,
  deleteQuote,
} from "../controllers/quoteController.js";
import {
  upsertMantraAudio,
  listMantraAudio,
  deleteMantraAudio,
} from "../controllers/mantraAudioController.js";
import {
  upsertDhyanAudio,
  listDhyanAudio,
  deleteDhyanAudio,
} from "../controllers/dhyanAudioController.js";
import { upsertSection } from "../controllers/homepageController.js";
import protect, { adminOnly } from "../middleware/authMiddleware.js";
import { adminLogin } from "../controllers/adminAuthController.js";
import { listUsers } from "../controllers/adminUsersController.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();
const adminLoginLimit = createRateLimiter({
  name: "admin_login",
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many admin login attempts. Please wait a few minutes and try again.",
});

// Memory storage with strict size limits & MIME filters (magic bytes are also checked in uploadToBlob / controllers).
const storage = multer.memoryStorage();
const rejectType = (msg) => Object.assign(new Error(msg), { status: 415 });
const imageUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 25 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpe?g|webp|gif|avif)$/i.test(String(file.mimetype || ""))) return cb(null, true);
    cb(rejectType("Only PNG, JPG, WebP, GIF, or AVIF images are allowed."));
  },
});
const audioUpload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || "").toLowerCase();
    if (mime.startsWith("audio/") || mime === "application/ogg" || mime === "video/webm") return cb(null, true);
    cb(rejectType("Only audio files (MP3, WAV, M4A, AAC, OGG, FLAC, WebM) are allowed."));
  },
});
const csvUpload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || "").toLowerCase();
    const name = String(file.originalname || "").toLowerCase();
    if (name.endsWith(".csv") || ["text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"].includes(mime)) {
      return cb(null, true);
    }
    cb(rejectType("Only CSV files are allowed."));
  },
});

// Admin login (unprotected)
router.get("/", (req, res) =>
  res.json({ success: true, message: "Admin router mounted" }),
);
// Helpful GET so visiting the URL in a browser doesn't return the global 404
router.get("/login", (req, res) =>
  res.json({
    success: true,
    message:
      "Use POST /api/admin/login with {email,password} JSON to authenticate",
  }),
);
router.post("/login", adminLoginLimit, adminLogin);

// List / Create (admin protected)
router.get("/tiles", protect, adminOnly, listTiles);
router.post("/tiles", protect, adminOnly, imageUpload.single("image"), createTile);

// Bulk CSV Import & Sample Download
router.get("/tiles/sample-csv", downloadSampleCsv);
router.get("/products/sample-csv", downloadSampleCsv);
router.post(
  "/tiles/import-csv",
  protect,
  adminOnly,
  csvUpload.single("file"),
  importTilesCsv
);
router.post(
  "/products/import-csv",
  protect,
  adminOnly,
  csvUpload.single("file"),
  importTilesCsv
);

// Read / Update / Delete
router.get("/tiles/:id", protect, adminOnly, getTile);
router.put(
  "/tiles/:id",
  protect,
  adminOnly,
  imageUpload.single("image"),
  updateTile,
);
router.patch("/tiles/:id/status", protect, adminOnly, toggleTileStatus);
router.delete("/tiles/:id", protect, adminOnly, deleteTile);

// Quotes (Today's Reflection) — admin protected
router.get("/quotes", protect, adminOnly, listQuotes);
router.post("/quotes", protect, adminOnly, createQuote);
router.get("/quotes/:id", protect, adminOnly, getQuote);
router.put("/quotes/:id", protect, adminOnly, updateQuote);
router.delete("/quotes/:id", protect, adminOnly, deleteQuote);

// 108-Day Mantra Sādhana audio — admin protected
router.get("/mantra-audio", protect, adminOnly, listMantraAudio);
router.put(
  "/mantra-audio/:day",
  protect,
  adminOnly,
  audioUpload.single("audio"),
  upsertMantraAudio,
);
router.delete("/mantra-audio/:day", protect, adminOnly, deleteMantraAudio);

// 21-Day Dhyan Challenge audio — admin protected
router.get("/dhyan-audio", protect, adminOnly, listDhyanAudio);
router.put(
  "/dhyan-audio/:day",
  protect,
  adminOnly,
  audioUpload.single("audio"),
  upsertDhyanAudio,
);
router.delete("/dhyan-audio/:day", protect, adminOnly, deleteDhyanAudio);

// Registered website users — admin protected
router.get("/users", protect, adminOnly, listUsers);

// Homepage content overrides — admin protected
router.put("/homepage/:key", protect, adminOnly, imageUpload.any(), upsertSection);

export default router;
