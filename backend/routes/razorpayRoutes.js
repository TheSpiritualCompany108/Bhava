import express from "express";
import { applyPromotion, config, createOrder, promotions, release, shippingInfo, verify, webhook } from "../controllers/razorpayController.js";
import { optionalAuth } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();
const FIFTEEN_MIN = 15 * 60 * 1000;
// Each attempt holds real stock, and guests can call this, so it is kept tight.
const createLimit = createRateLimiter({ name: "rzp_create", windowMs: FIFTEEN_MIN, max: 10, message: "Too many checkout attempts. Please wait a few minutes and try again." });
const browserLimit = createRateLimiter({ name: "rzp_browser", windowMs: FIFTEEN_MIN, max: 40 });
// Razorpay's servers share a few IPs across all our customers, so limit per order instead of per IP.
const callbackLimit = createRateLimiter({ name: "rzp_callback", windowMs: FIFTEEN_MIN, max: 60, keyFn: (req) => String(req.body?.order_id || req.query?.order_id || "none") });

router.get("/config", config);
router.post("/order", createLimit, optionalAuth, createOrder);
router.post("/verify", browserLimit, verify);
router.post("/release", browserLimit, release);
router.post("/webhook", webhook);

router.route("/shipping-info").get(callbackLimit, shippingInfo).post(callbackLimit, shippingInfo);
router.route("/promotions").get(callbackLimit, promotions).post(callbackLimit, promotions);
router.route("/apply-promotion").get(callbackLimit, applyPromotion).post(callbackLimit, applyPromotion);

export default router;
