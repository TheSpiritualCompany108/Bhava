import mongoose from "mongoose";
import Order from "../models/Order.js";
import Cart from "../models/Cart.js";
import { priceCart, requirementsOf } from "../data/catalog.js";
import { loadCtx, loadStock, deductStock, restoreStock, logOrderMovements } from "../services/catalogService.js";
import { findApplicableCoupon, checkDonation, listPublicCoupons, redeemCoupon, releaseCoupon } from "../services/offersService.js";
import { cleanAddress, orderItemsFrom } from "./orderController.js";
import {
  CHECKOUT_TIMEOUT_SEC, magicEnabled, onlineEnabled, razorpayKeyId, releaseIfUnpaid, rzp, settleOrder, sweepAbandoned, toPaise,
  validPaymentSignature, validWebhookSignature,
} from "../services/razorpayService.js";

const fail = (res, status, message, code) => res.status(status).json({ success: false, code, message });

const summary = (o) => ({
  orderId: o._id,
  total: o.pricing.total,
  shipping: o.pricing.shipping,
  paymentMethod: o.paymentMethod,
  phone: [o.address.countryCode, o.address.phone].filter(Boolean).join(" "),
  city: o.address.city,
  state: o.address.state,
  pincode: o.address.pincode,
  items: o.items.map((l) => ({
    item_id: l.kind === "bundle" ? `bundle:${l.slug}` : l.slug,
    item_name: l.title, item_variant: l.variantLabel, price: l.priceNum, quantity: l.quantity,
  })),
});

/** GET /config — lets the storefront show each option only when it can really be used. */
export const config = async (_req, res) => {
  const enabled = magicEnabled(), online = onlineEnabled();
  // The bag and checkout pages call this, so stock from abandoned payments comes back without waiting for an admin
  if (enabled || online) await sweepAbandoned().catch((e) => console.error("[razorpay] sweep:", e.message));
  res.json({ success: true, enabled, online });
};

/**
 * POST /order — prices the bag, holds the stock and opens a Razorpay order.
 * Magic Checkout: guest or signed-in; the popup collects the address and adds shipping.
 * standard: true = the normal popup from our checkout page: signed-in, address sent here, shipping included.
 */
export const createOrder = async (req, res) => {
  const standard = req.body?.standard === true;
  if (!(standard ? onlineEnabled() : magicEnabled())) return fail(res, 503, "Online payment is not available right now.");
  let need = null, coupon = null, order = null, redeemed = false;
  try {
    await sweepAbandoned();
    const { items, couponCode = "", donation: donationRaw = 0 } = req.body || {};
    if (!Array.isArray(items) || !items.length) return fail(res, 400, "Your cart is empty.");
    const userId = mongoose.isValidObjectId(req.userId) ? req.userId : null;
    let delivery = {};
    if (standard) {
      if (!userId) return fail(res, 401, "Please sign in with your customer account to place an order.");
      const { address, error } = cleanAddress(req.body.address);
      if (error) return fail(res, 400, error);
      delivery = { address, notes: String(req.body.notes || "").trim().slice(0, 500), razorpay: { standard: true } };
    }

    const [ctx, stock] = await Promise.all([loadCtx(), loadStock()]);
    const found = await findApplicableCoupon(couponCode, priceCart(items, stock, ctx).subtotal, userId);
    if (found.error) return fail(res, 409, `${found.error} Please review your coupon.`, "COUPON_INVALID");
    const { amount: donation, error: donationError } = await checkDonation(donationRaw);
    if (donationError) return fail(res, 409, donationError, "DONATION_INVALID");
    const priced = priceCart(items, stock, ctx, { coupon: found.coupon, donation });
    const bad = priced.lines.find((l) => !l.ok);
    if (bad) return fail(res, 409, `${bad.title || "An item in your cart"}: ${bad.message} Please review your cart.`, "CART_INVALID");

    if (found.coupon) {
      if (!(await redeemCoupon(found.coupon.code))) return fail(res, 409, "This coupon has just been fully redeemed.", "COUPON_INVALID");
      coupon = found.coupon;
      redeemed = true;
    }
    const wanted = requirementsOf(priced.lines);
    const deducted = await deductStock(wanted);
    if (!deducted) {
      if (coupon) await releaseCoupon(coupon.code);
      return fail(res, 409, "Sorry — an item in your cart just went out of stock. Please review your cart.", "OUT_OF_STOCK");
    }
    need = wanted;

    order = await Order.create({
      userId,
      type: "order",
      checkoutState: "open",
      items: orderItemsFrom(priced.lines, ctx),
      amount: priced.total,
      pricing: {
        subtotal: priced.subtotal, discount: priced.couponDiscount, mrpTotal: priced.mrpTotal, productDiscount: priced.productDiscount,
        couponCode: coupon?.code || "", donation: priced.donation, shipping: priced.shipping, total: priced.total,
      },
      paymentMethod: "online",
      paymentStatus: "pending",
      ...delivery,
    });
    await logOrderMovements(deducted, order._id);

    const base = { currency: "INR", receipt: String(order._id), notes: { bhava_order: String(order._id) } };
    const remote = await rzp("/orders", { method: "POST", body: standard ? { ...base, amount: toPaise(priced.total) } : { ...base, ...magicAmounts(priced, order) } });
    order.razorpay.orderId = remote.id;
    await order.save();

    res.status(201).json({
      success: true, key: razorpayKeyId(), orderId: order._id, razorpayOrderId: remote.id,
      timeout: CHECKOUT_TIMEOUT_SEC, showCoupons: !coupon,
    });
  } catch (err) {
    console.error("[razorpay] create:", err.message);
    // Undo the hold (an existing order restores its own stock and coupon exactly once)
    if (order) await releaseIfUnpaid({ _id: order._id }).catch((e) => console.error("[razorpay] undo:", e.message));
    else {
      if (need) await restoreStock(need);
      if (redeemed) await releaseCoupon(coupon.code);
    }
    fail(res, 502, "Could not start the payment. You have not been charged. Please try again.");
  }
};

/** Magic Checkout needs every item listed. Razorpay adds shipping from our shipping-info URL, so it is left out here. */
function magicAmounts(priced, order) {
  const goods = toPaise(priced.total - priced.shipping);
  const site = String(process.env.CLIENT_URL || "").replace(/\/$/, "");
  const image = (src) => (/^https?:/.test(src) ? src : src && site ? encodeURI(`${site}${src}`) : "");
  const lineItems = priced.lines.map((l, i) => ({
    sku: l.components[0]?.sku || l.slug,
    variant_id: String(l.lineId).slice(0, 100),
    price: toPaise(l.unitMrp),
    offer_price: toPaise(l.unitPrice),
    quantity: l.quantity,
    name: l.title,
    description: l.variantLabel || l.title,
    image_url: image(order.items[i].image),
  }));
  if (priced.donation) {
    const amount = toPaise(priced.donation);
    lineItems.push({ sku: "DONATION", variant_id: "donation", price: amount, offer_price: amount, quantity: 1, name: "Donation", description: "Donation", image_url: "" });
  }
  return { amount: goods, line_items_total: goods, line_items: lineItems };
}

const findOwn = (req) => {
  const { orderId, razorpayOrderId } = req.body || {};
  if (!mongoose.isValidObjectId(orderId) || typeof razorpayOrderId !== "string" || !razorpayOrderId) return null;
  return Order.findOne({ _id: orderId, "razorpay.orderId": razorpayOrderId });
};

/** POST /verify — the browser is back from the popup. The signature proves it; Razorpay's own record decides the rest. */
export const verify = async (req, res) => {
  try {
    const order = await findOwn(req);
    if (!order) return fail(res, 404, "Order not found.");
    const { paymentId, signature } = req.body;
    if (!validPaymentSignature(order.razorpay.orderId, String(paymentId || ""), signature)) return fail(res, 400, "Payment could not be verified.");
    const settled = await settleOrder(order);
    if (settled.checkoutState !== "placed") return res.status(202).json({ success: true, pending: true, orderId: order._id });
    if (settled.userId) Cart.updateOne({ userId: settled.userId }, { items: [] }).catch(() => {});
    res.json({ success: true, ...summary(settled) });
  } catch (err) {
    console.error("[razorpay] verify:", err.message);
    // The webhook will still record it, so never tell a paying customer that the payment failed
    res.status(202).json({ success: true, pending: true, orderId: req.body?.orderId });
  }
};

/** POST /release — the customer closed the popup without paying. */
export const release = async (req, res) => {
  try {
    const order = await findOwn(req);
    if (order?.checkoutState === "open") await releaseIfUnpaid(order, { keepAttempted: true });
  } catch (err) {
    console.error("[razorpay] release:", err.message);
  }
  res.json({ success: true });
};

/** POST /webhook — signed by Razorpay. Any 5xx makes Razorpay retry. */
export const webhook = async (req, res) => {
  if (!validWebhookSignature(req.rawBody, req.get("x-razorpay-signature"))) return fail(res, 400, "Invalid signature.");
  try {
    const p = req.body?.payload || {};
    const rzpOrderId = p.order?.entity?.id || p.payment?.entity?.order_id;
    const order = typeof rzpOrderId === "string" ? await Order.findOne({ "razorpay.orderId": rzpOrderId }) : null;
    if (order) await settleOrder(order);
    res.json({ success: true });
  } catch (err) {
    console.error("[razorpay] webhook:", err.message);
    fail(res, 500, "Try again.");
  }
};

// ── Called by Razorpay while the popup is open. Razorpay requires these to be public, so they only ever
//    answer for an open checkout and never return customer data. Its docs are unclear on GET vs POST: both work.
const callbackInput = (req) => ({ ...req.query, ...(req.body || {}) });
const openOrder = (id) => (mongoose.isValidObjectId(id) ? Order.findOne({ _id: String(id), checkoutState: "open" }).lean() : null);

export const shippingInfo = async (req, res) => {
  try {
    const { order_id: id, addresses } = callbackInput(req);
    const order = await openOrder(id);
    if (!order || !Array.isArray(addresses)) return fail(res, 404, "Order not found.");
    res.json({
      addresses: addresses.slice(0, 20).map((a) => {
        const country = String(a?.country || "");
        const serviceable = /^(in|ind|india)$/i.test(country) && /^[1-9]\d{5}$/.test(String(a?.zipcode || ""));
        return {
          id: a?.id, zipcode: a?.zipcode, country: a?.country,
          shipping_methods: [{
            id: "standard", name: "Standard delivery", description: "Delivery within India",
            serviceable, shipping_fee: toPaise(order.pricing.shipping), cod: serviceable, cod_fee: 0,
          }],
        };
      }),
    });
  } catch (err) {
    console.error("[razorpay] shipping:", err.message);
    fail(res, 500, "Try again.");
  }
};

export const promotions = async (req, res) => {
  try {
    const order = await openOrder(callbackInput(req).order_id);
    if (!order || order.pricing.couponCode) return res.json({ promotions: [] });
    const list = (await listPublicCoupons(order.pricing.subtotal)).filter((c) => c.eligible && c.saves > 0);
    res.json({ promotions: list.map((c) => ({ code: c.code, summary: c.title || `Save ₹${c.saves}`, description: `You save ₹${c.saves} on this order` })) });
  } catch (err) {
    console.error("[razorpay] promotions:", err.message);
    fail(res, 500, "Try again.");
  }
};

export const applyPromotion = async (req, res) => {
  const refuse = (failure_code, failure_reason) => res.status(400).json({ failure_code, failure_reason });
  try {
    const { order_id: id, code, contact } = callbackInput(req);
    const order = await openOrder(id);
    if (!order) return refuse("INVALID_PROMOTION", "This checkout has expired.");
    if (order.pricing.couponCode) return refuse("REQUIREMENT_NOT_MET", "A coupon is already applied to this order.");
    const { coupon, error, saves } = await findApplicableCoupon(code, order.pricing.subtotal, order.userId, contact);
    if (!coupon) return refuse("REQUIREMENT_NOT_MET", error || "Please enter a coupon code.");
    res.json({
      promotion: {
        reference_id: String(coupon._id), type: "coupon", code: coupon.code,
        value: toPaise(saves), value_type: "fixed_amount", description: coupon.title || coupon.code,
      },
    });
  } catch (err) {
    console.error("[razorpay] apply promotion:", err.message);
    fail(res, 500, "Try again.");
  }
};
