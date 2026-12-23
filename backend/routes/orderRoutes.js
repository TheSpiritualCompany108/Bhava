import express from "express";
import {
  createPreorder,
  placeOrder,
  checkout,
  getMyOrders,
  cancelMyOrder,
  hideMyOrder,
  getAllOrders,
  getCustomers,
  updateOrderStatus,
} from "../controllers/orderController.js";
import protect, { adminOnly } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../utils/rateLimit.js";

const router = express.Router();
const FIFTEEN_MIN = 15 * 60 * 1000;
const preorderLimit = createRateLimiter({ name: "order_preorder", windowMs: FIFTEEN_MIN, max: 10, message: "Too many pre-order requests. Please try again later." });
const checkoutLimit = createRateLimiter({ name: "order_checkout", windowMs: FIFTEEN_MIN, max: 15, message: "Too many checkout attempts. Please wait a moment and try again." });

// Public: SacredJourney pre-order CTA (no login needed)
router.post("/preorder", preorderLimit, createPreorder);

// Protected: place order from cart
router.post("/", protect, placeOrder);

// Protected: secure checkout (server re-prices items)
router.post("/checkout", protect, checkoutLimit, checkout);

// Protected: get current user's orders
router.get("/", protect, getMyOrders);

// Customer: cancel own pending/confirmed order
router.post("/:id/cancel", protect, cancelMyOrder);

// Customer: soft-remove cancelled/delivered order from My Orders
router.delete("/:id", protect, hideMyOrder);

// Protected: admin — all orders
router.get("/all", protect, adminOnly, getAllOrders);

// Protected: admin — customers (registered + guests), each with their orders
router.get("/customers", protect, adminOnly, getCustomers);

// Admin: change order status (cancelling restores component stock once)
router.patch("/:id/status", protect, adminOnly, updateOrderStatus);

export default router;
