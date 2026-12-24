// import express from "express";
// import mongoose from "mongoose";
// import cors from "cors";
// import dotenv from "dotenv";
// import authRoutes from "./routes/authRoutes.js";
// import contactRoutes from "./routes/contactRoutes.js";
// import cartRoutes from "./routes/cartRoutes.js";
// import orderRoutes from "./routes/orderRoutes.js";
// import careerRoutes from "./routes/careerRoutes.js";
// import missionRoutes from "./routes/missionRoutes.js";

// dotenv.config();

// const app = express();
// const PORT = process.env.PORT || 5000;

// // ── Middleware ────────────────────────────────────────────────
// const corsOptions = {
//   origin: [
//     "http://localhost:5173",
//     "http://localhost:3000",
//     process.env.CLIENT_URL,
//   ].filter(Boolean),
//   credentials: true,
// };
// app.use(cors(corsOptions));
// app.options("*", cors(corsOptions));
// app.use(express.json({ limit: "10mb" }));
// app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// // ── Routes ────────────────────────────────────────────────────
// app.use("/api/auth", authRoutes);
// app.use("/api/contact", contactRoutes);
// app.use("/api/cart", cartRoutes);
// app.use("/api/orders", orderRoutes);
// app.use("/api/career", careerRoutes);
// app.use("/api/mission", missionRoutes);

// // Health check
// app.get("/api/health", (req, res) => {
//   res.json({ success: true, message: "Bhava API is running" });
// });

// // 404 fallback
// app.use((req, res) => {
//   res.status(404).json({ success: false, message: "Route not found" });
// });

// // Global error handler
// app.use((err, req, res, next) => {
//   console.error(err.stack);
//   res.status(500).json({ success: false, message: "Internal server error" });
// });

// // ── Database + Start ─────────────────────────────────────────
// mongoose
//   .connect(process.env.MONGODB_URL)
//   .then(() => {
//     console.log("Connected to MongoDB");
//     app.listen(PORT, () => {
//       console.log(`Server running on http://localhost:${PORT}`);
//     });
//   })
//   .catch((err) => {
//     console.error("MongoDB connection error:", err.message);
//     process.exit(1);
//   });

import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import authRoutes from "./routes/authRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import careerRoutes from "./routes/careerRoutes.js";
import tilesRoutes from "./routes/tilesRoutes.js";
import quotesRoutes from "./routes/quotesRoutes.js";
import mantraAudioRoutes from "./routes/mantraAudioRoutes.js";
import dhyanAudioRoutes from "./routes/dhyanAudioRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import kundliRoutes from "./routes/kundliRoutes.js";
import horoscopeRoutes from "./routes/horoscopeRoutes.js";
import homepageRoutes from "./routes/homepageRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import catalogRoutes from "./routes/catalogRoutes.js";
import razorpayRoutes from "./routes/razorpayRoutes.js";
import { bootstrapCatalogIfEmpty } from "./services/catalogService.js";
import { sanitizeRequestInputs, securityHeaders } from "./utils/security.js";
import { createRateLimiter } from "./utils/rateLimit.js";
import { metaFeed, metaFeedImage } from "./controllers/metaFeedController.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;
app.disable("x-powered-by");

// ── Database ──────────────────────────────────────────────────
// Never exit when MongoDB is briefly unreachable: on Vercel that kills the request being served.
// Until the first connection succeeds, each request waits for it and retries; later drops reconnect by themselves.
let dbReady = false;
let dbConnecting = null;
const connectDb = () => {
  if (dbReady) return Promise.resolve();
  dbConnecting ??= mongoose
    .connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 8000 })
    .then(() => {
      dbReady = true;
      console.log("Connected to MongoDB");
      // First run only: if no catalogue exists yet, load the approved catalogue (additive; never overwrites)
      bootstrapCatalogIfEmpty().catch((e) => console.error("Catalogue bootstrap failed:", e.message));
    })
    .catch((err) => {
      console.error("MongoDB connection error:", err.message);
      throw err;
    })
    .finally(() => { dbConnecting = null; });
  return dbConnecting;
};
const requireDb = async (req, res, next) => {
  if (dbReady || req.originalUrl.startsWith("/api/health")) return next();
  try {
    // The attempt already running may have gone stale while Vercel had the function paused, so try once more
    await connectDb().catch(connectDb);
  } catch {
    return res.status(503).set("Retry-After", "5").json({ success: false, message: "Service is busy. Please try again in a moment." });
  }
  next();
};
// Keep server-constructed Mongoose operators ($ne, $nin, $gt) intact;
// untrusted req.body/query/params operators are stripped by sanitizeRequestInputs below.

// ── Middleware ────────────────────────────────────────────────
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5180",
  "http://localhost:3000",
  "https://bhava-fkv3.vercel.app",
  "https://bhava-beige.vercel.app",
  "https://bhavaglobal.com",
  "https://www.bhavaglobal.com",
  process.env.CLIENT_URL,
].filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // allow requests with no origin (mobile apps, curl, Postman)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS blocked: ${origin}`));
    }
  },
  credentials: true,
};

// Behind Vercel / a proxy: use the real client IP (needed for per-IP rate limits)
app.set("trust proxy", 1);
app.use(securityHeaders);

// Meta Commerce Manager product feed. Registered BEFORE the CORS allow-list and the API rate limit
// so Meta's crawler (any origin, no login) can always fetch it.
app.get("/meta-feed.xml", requireDb, metaFeed);
app.get("/meta-feed/image/:kind/:slug/:n.jpg", requireDb, metaFeedImage);

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(express.json({
  limit: "10mb",
  // Razorpay signs the exact bytes it sent, so keep them for the webhook
  verify: (req, _res, buf) => { if (req.originalUrl.startsWith("/api/payments/razorpay/webhook")) req.rawBody = buf; },
}));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(sanitizeRequestInputs);

// Create uploads directory if it doesn't exist
const uploadsPath = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}

// serve uploaded files from backend/uploads safely (preserving cross-origin asset loading)
app.use(
  "/uploads",
  express.static(uploadsPath, {
    setHeaders: (res, filePath) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      if (/\.(html?|svg|xhtml|js|mjs)$/i.test(filePath)) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Content-Disposition", "attachment");
      }
    },
  }),
);

// ── Routes ────────────────────────────────────────────────────
const apiBaselineLimit = createRateLimiter({
  name: "api_global",
  windowMs: 5 * 60 * 1000,
  max: 300,
  useDatabase: false,
  message: "Too many requests. Please slow down and try again shortly.",
});
app.use("/api", requireDb);
// Before the per-IP limit: Razorpay calls these for every customer from the same few IPs (they have their own limits)
app.use("/api/payments/razorpay", razorpayRoutes);
app.use("/api", apiBaselineLimit);
app.use("/api/auth", authRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/catalog", catalogRoutes);
app.use("/api/career", careerRoutes);
app.use("/api/tiles", tilesRoutes);
app.use("/api/quotes", quotesRoutes);
app.use("/api/mantra-audio", mantraAudioRoutes);
app.use("/api/dhyan-audio", dhyanAudioRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/kundli", kundliRoutes);
app.use("/api/horoscope", horoscopeRoutes);
app.use("/api/homepage", homepageRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/reviews", reviewRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "Bhava API is running" });
});

// 404 fallback
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Global error handler
app.use((err, req, res, next) => {
  if (err?.name === "MulterError") {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = err.code === "LIMIT_FILE_SIZE" ? "Uploaded file is too large." : err.message;
    return res.status(status).json({ success: false, message });
  }
  if (err?.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ success: false, message: err.message || "Bad request" });
  }
  console.error(err.stack);
  res.status(500).json({ success: false, message: "Internal server error" });
});

// ── Start ─────────────────────────────────────────────────────
connectDb()
  .catch(() => {}) // already logged; the next request tries again
  .then(() => app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  }));
export default app;
