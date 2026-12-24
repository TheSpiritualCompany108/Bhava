import mongoose from "mongoose";
import Order, { PLACED } from "../models/Order.js";
import User from "../models/User.js";
import Cart from "../models/Cart.js";
import { priceCart, requirementsOf } from "../data/catalog.js";
import { loadCtx, loadStock, deductStock, restoreStock, logOrderMovements, cancelOrderAndRestock, ApiError } from "../services/catalogService.js";
import { upsertUserAddress } from "./authController.js";
import { sweepAbandoned } from "../services/razorpayService.js";
import { findApplicableCoupon, checkDonation, redeemCoupon, releaseCoupon } from "../services/offersService.js";

/** Admin panel JWT uses id: "admin" — not a Mongo ObjectId. Storefront users use real ids. */
function orderUserId(raw) {
  return mongoose.isValidObjectId(raw) ? raw : null;
}

// Helper: parse "₹1,299" → 1299
const parsePrice = (str) => {
  if (typeof str === "number") return str;
  return parseInt(String(str).replace(/[₹,]/g, ""), 10) || 0;
};

/** Priced cart lines → the item records stored on an order. */
export const orderItemsFrom = (lines, ctx) => lines.map((l) => ({
  productId: l.lineId,
  title: l.title,
  price: `₹${l.unitPrice.toLocaleString("en-IN")}`,
  priceNum: l.unitPrice,
  image: (l.kind === "bundle" ? ctx.getBundle?.(l.slug)?.image : ctx.getProduct?.(l.slug)?.image) || "",
  category: l.category,
  quantity: l.quantity,
  kind: l.kind,
  slug: l.slug,
  variantLabel: l.variantLabel,
  components: l.components,
}));

const clean = (v) => String(v || "").trim();

/** Check and tidy a delivery address from the checkout page: { address } or { error }. */
export function cleanAddress(raw) {
  const address = raw || {};
  const addressTypeRaw = clean(address.addressType);
  let countryCode = clean(address.countryCode) || "+91";
  if (!countryCode.startsWith("+")) countryCode = `+${countryCode}`;
  const phoneDigits = clean(address.phone).replace(/\D/g, "");
  const a = {
    fullName: clean(address.fullName),
    countryCode,
    phone: countryCode === "+91" ? phoneDigits.slice(-10) : phoneDigits.slice(0, 15),
    line1: clean(address.line1),
    line2: clean(address.line2),
    city: clean(address.city),
    state: clean(address.state),
    pincode: clean(address.pincode),
    addressType: addressTypeRaw === "Office" ? "Office" : "Home",
  };
  if (a.fullName.length < 2) return { error: "Please enter your full name." };
  if (a.countryCode === "+91") {
    if (!/^[6-9]\d{9}$/.test(a.phone)) {
      return { error: "Please enter a valid 10-digit mobile number." };
    }
  } else if (!/^\d{7,15}$/.test(a.phone)) {
    return { error: "Please enter a valid mobile number." };
  }
  if (a.line1.length < 5) return { error: "Please enter your full address." };
  if (!a.city) return { error: "Please enter your city." };
  if (!a.state) return { error: "Please select your state." };
  if (!/^\d{6}$/.test(a.pincode)) return { error: "Please enter a valid 6-digit pincode." };
  return { address: a };
}

// POST /api/orders/preorder  — SacredJourney "Pre-Order Now" CTA (public)
export const createPreorder = async (req, res) => {
  try {
    const { name, email, mobile, notes } = req.body;

    if (!email && !mobile) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least an email or mobile number.",
      });
    }

    // Fixed pre-order product (the launch collection)
    const preorderItem = {
      productId: 0,
      title: "BHAVA Launch Collection",
      price: "₹1,299",
      priceNum: 1299,
      image: "",
      category: "PRE-ORDER",
      quantity: 1,
    };

    const order = await Order.create({
      userId: req.userId || null,
      guestEmail: email || "",
      guestName: name || "",
      guestMobile: mobile || "",
      type: "preorder",
      items: [preorderItem],
      amount: 1299,
      notes: notes || "",
    });

    res.status(201).json({
      success: true,
      message: "Pre-order placed! We'll contact you with confirmation details.",
      orderId: order._id,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error. Please try again." });
  }
};

// POST /api/orders — legacy server-cart order path. Disabled: it bypassed catalogue pricing,
// shipping and component-level inventory checks. All purchases go through /api/orders/checkout.
export const placeOrder = async (req, res) => {
  res.status(410).json({ success: false, message: "Please use the checkout page to place your order." });
};

// GET /api/orders  — get user's orders (protected)
export const getMyOrders = async (req, res) => {
  try {
    const userId = orderUserId(req.userId);
    if (!userId) {
      return res.status(200).json({ success: true, count: 0, orders: [] });
    }
    const orders = await Order.find({ userId, hiddenFromUser: { $ne: true }, ...PLACED }).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: orders.length, orders });
  } catch (err) {
    console.error("getMyOrders:", err.message);
    res.status(500).json({ success: false, message: "Server error." });
  }
};

// POST /api/orders/:id/cancel — customer cancels own pending/confirmed order
export const cancelMyOrder = async (req, res) => {
  try {
    const userId = orderUserId(req.userId);
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please sign in with your customer account." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid order id." });
    }
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found." });
    if (!order.userId || String(order.userId) !== String(userId)) {
      return res.status(403).json({ success: false, message: "You can only cancel your own orders." });
    }
    if (!["pending", "confirmed"].includes(order.status)) {
      return res.status(409).json({
        success: false,
        message: order.status === "cancelled"
          ? "This order is already cancelled."
          : `A ${order.status} order cannot be cancelled online. Please contact support.`,
      });
    }

    const { order: cancelled, restored } = await cancelOrderAndRestock(order._id, {
      actor: String(userId),
    });
    res.status(200).json({
      success: true,
      message: "Order cancelled successfully.",
      order: cancelled,
      restored,
    });
  } catch (err) {
    if (err instanceof ApiError) return res.status(err.status).json({ success: false, message: err.message });
    console.error("cancelMyOrder:", err.message);
    res.status(500).json({ success: false, message: "Server error." });
  }
};

// DELETE /api/orders/:id — customer soft-removes order from My Orders
export const hideMyOrder = async (req, res) => {
  try {
    const userId = orderUserId(req.userId);
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please sign in with your customer account." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid order id." });
    }
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found." });
    if (!order.userId || String(order.userId) !== String(userId)) {
      return res.status(403).json({ success: false, message: "You can only remove your own orders." });
    }
    // Only remove finished/cancelled orders from the list (active ones must be cancelled first)
    if (!["cancelled", "delivered"].includes(order.status)) {
      return res.status(409).json({
        success: false,
        message: "Cancel the order first, or wait until it is delivered, before removing it.",
      });
    }
    order.hiddenFromUser = true;
    await order.save();
    res.status(200).json({ success: true, message: "Order removed from your list." });
  } catch (err) {
    console.error("hideMyOrder:", err.message);
    res.status(500).json({ success: false, message: "Server error." });
  }
};

// POST /api/orders/checkout — secure checkout (protected)
// body: { items: [{ kind, slug, variant?, selection?, quantity }], address, notes, paymentMethod }
// Prices, shipping and stock are always computed server-side from the master catalogue.
// Stock for every component SKU is deducted atomically; bundles deduct their actual components.
export const checkout = async (req, res) => {
  try {
    const { items, address = {}, notes = "", paymentMethod = "cod", couponCode = "", donation: donationRaw = 0 } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Your cart is empty." });
    }
    if (paymentMethod !== "cod") {
      return res.status(400).json({ success: false, message: "Online payment is not available yet. Please choose Cash on Delivery." });
    }

    const { address: a, error: addressError } = cleanAddress(address);
    if (addressError) return res.status(400).json({ success: false, message: addressError });

    // Validate + price against current stock
    const [ctx, stock] = await Promise.all([loadCtx(), loadStock()]);
    const uid = orderUserId(req.userId);
    const firstPass = priceCart(items, stock, ctx);
    const { coupon, error: couponError } = await findApplicableCoupon(couponCode, firstPass.subtotal, uid);
    if (String(couponCode || "").trim() && couponError) {
      return res.status(409).json({ success: false, code: "COUPON_INVALID", message: `${couponError} Please review your coupon.` });
    }
    const { amount: donation, error: donationError } = await checkDonation(donationRaw);
    if (donationError) return res.status(409).json({ success: false, code: "DONATION_INVALID", message: donationError });
    const priced = priceCart(items, stock, ctx, { coupon, donation });
    const bad = priced.lines.find((l) => !l.ok);
    if (bad) {
      return res.status(409).json({
        success: false,
        code: "CART_INVALID",
        message: `${bad.title || "An item in your cart"}: ${bad.message} Please review your cart.`,
      });
    }

    // Reserve (deduct) every component SKU atomically — fails closed if anything raced out of stock
    const need = requirementsOf(priced.lines);
    // Count the coupon redemption first (atomic against the usage limit); undone below if anything later fails
    if (coupon && !(await redeemCoupon(coupon.code))) {
      return res.status(409).json({ success: false, code: "COUPON_INVALID", message: "This coupon has just been fully redeemed." });
    }
    const deducted = await deductStock(need);
    if (!deducted) {
      if (coupon) await releaseCoupon(coupon.code);
      return res.status(409).json({
        success: false,
        code: "OUT_OF_STOCK",
        message: "Sorry — an item in your cart just went out of stock. Please review your cart.",
      });
    }

    const orderItems = orderItemsFrom(priced.lines, ctx);

    const userId = orderUserId(req.userId);
    if (!userId) {
      await restoreStock(need);
      if (coupon) await releaseCoupon(coupon.code);
      return res.status(401).json({
        success: false,
        message: "Please sign in with your customer account to place an order.",
      });
    }

    let order;
    try {
      order = await Order.create({
        userId,
        type: "order",
        items: orderItems,
        amount: priced.total,
        pricing: {
          subtotal: priced.subtotal, discount: priced.couponDiscount, mrpTotal: priced.mrpTotal, productDiscount: priced.productDiscount,
          couponCode: coupon?.code || "", donation: priced.donation, shipping: priced.shipping, total: priced.total,
        },
        address: a,
        paymentMethod: "cod",
        paymentStatus: "pending",
        notes: clean(notes).slice(0, 500),
      });
    } catch (err) {
      await restoreStock(need);
      if (coupon) await releaseCoupon(coupon.code);
      throw err;
    }
    await logOrderMovements(deducted, order._id); // audit trail (best-effort, never blocks the order)

    // Best-effort: empty the server-side cart + save delivery address to the user's book
    Cart.updateOne({ userId }, { items: [] }).catch(() => {});
    upsertUserAddress(userId, { ...a, makeDefault: true }, { makeDefault: true }).catch((e) => {
      console.error("[checkout] address save:", e.message);
    });

    res.status(201).json({
      success: true,
      message: "Order placed successfully!",
      orderId: order._id,
      total: priced.total,
      shipping: priced.shipping,
      subtotal: priced.subtotal,
      couponDiscount: priced.couponDiscount,
      donation: priced.donation,
      items: orderItems.map((l) => ({
        item_id: l.kind === "bundle" ? `bundle:${l.slug}` : l.slug,
        item_name: l.title,
        item_variant: l.variantLabel,
        price: l.priceNum,
        quantity: l.quantity,
        sku: (l.components || []).map((c) => c.sku).filter(Boolean),
      })),
    });
  } catch (err) {
    console.error("[checkout]", err);
    res.status(500).json({
      success: false,
      message: "Server error. Please try again.",
      detail: process.env.NODE_ENV === "production" ? undefined : String(err?.message || err),
    });
  }
};

// GET /api/orders/all  — admin: all orders (protected)
export const getAllOrders = async (req, res) => {
  try {
    const orders = await Order.find(PLACED)
      .populate("userId", "name email")
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error." });
  }
};

// GET /api/orders/customers — admin: every customer as a separate entry with their own orders.
// Registered users are one entry per account (even with no orders); guests are one entry per mobile number (or email).
export const getCustomers = async (req, res) => {
  try {
    await sweepAbandoned().catch((e) => console.error("[razorpay] sweep:", e.message));
    const [users, orders] = await Promise.all([
      User.find({}, "name email addresses createdAt").lean(),
      Order.find(PLACED).sort({ createdAt: -1 }).lean(),
    ]);
    const map = new Map();
    for (const u of users) {
      const a = (u.addresses || []).find((x) => x.makeDefault) || u.addresses?.[0];
      map.set(`user:${u._id}`, { key: `user:${u._id}`, type: "registered", name: u.name, email: u.email, phone: a?.phone || "", since: u.createdAt, orders: [] });
    }
    for (const o of orders) {
      const phone = String(o.guestMobile || o.address?.phone || "").replace(/\D/g, "").slice(-10);
      const email = String(o.guestEmail || "").toLowerCase();
      const name = o.guestName || o.address?.fullName || "";
      let key = `user:${o.userId}`;
      if (!o.userId || !map.has(key)) key = `guest:${phone || email || o._id}`;
      if (!map.has(key)) map.set(key, { key, type: "guest", name, email, phone, since: o.createdAt, orders: [] });
      const c = map.get(key);
      c.name ||= name;
      c.phone ||= phone;
      c.email ||= email;
      if (c.type === "guest") c.since = o.createdAt; // newest first, so this ends on their first order
      c.orders.push({
        _id: o._id, createdAt: o.createdAt, type: o.type, status: o.status, amount: o.amount, pricing: o.pricing, address: o.address,
        paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, paymentId: o.razorpay?.paymentId || "", attention: o.attention || "", notes: o.notes || "",
        items: (o.items || []).map((i) => ({ title: i.title, variantLabel: i.variantLabel, quantity: i.quantity, priceNum: i.priceNum })),
      });
    }
    const customers = [...map.values()].map((c) => ({
      ...c,
      spent: c.orders.filter((o) => o.status !== "cancelled" && o.type !== "preorder").reduce((n, o) => n + (o.amount || 0), 0),
      lastOrderAt: c.orders[0]?.createdAt || null,
    })).sort((a, b) => new Date(b.lastOrderAt || b.since) - new Date(a.lastOrderAt || a.since));
    res.json({ success: true, customers });
  } catch (err) {
    console.error("getCustomers:", err.message);
    res.status(500).json({ success: false, message: "Server error." });
  }
};

// PATCH /api/orders/:id/status — admin. Cancelling returns each component SKU's stock exactly once.
export const updateOrderStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid order id." });
    }
    const status = String(req.body?.status || "");
    if (!["pending", "confirmed", "shipped", "delivered", "cancelled"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status." });
    }
    if (status === "cancelled") {
      const { order, restored } = await cancelOrderAndRestock(req.params.id, { actor: String(req.userId || "admin") });
      return res.json({ success: true, message: `Order cancelled. Stock returned for ${Object.keys(restored).length} SKU(s).`, order, restored });
    }
    const current = await Order.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: "Order not found." });
    if (current.status === "cancelled") {
      return res.status(409).json({ success: false, message: "A cancelled order cannot be reopened (its stock has already been returned). Ask the customer to place a new order." });
    }
    current.status = status;
    await current.save();
    res.json({ success: true, message: `Order marked ${status}.`, order: current });
  } catch (err) {
    if (err instanceof ApiError) return res.status(err.status).json({ success: false, message: err.message });
    res.status(500).json({ success: false, message: "Server error." });
  }
};
