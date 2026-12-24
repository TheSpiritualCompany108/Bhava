// Razorpay (Magic Checkout and the normal payment popup): API client, signatures and order settlement.
// Razorpay amounts are paise; everything stored on our Order is rupees.
import crypto from "node:crypto";
import Order from "../models/Order.js";
import { cancelOrderAndRestock } from "./catalogService.js";
import { redeemCoupon } from "./offersService.js";

const API = "https://api.razorpay.com/v1";
/** The popup closes itself after this long; stock is only released well after that. */
export const CHECKOUT_TIMEOUT_SEC = 15 * 60;
export const HOLD_MS = 30 * 60 * 1000;

export const toPaise = (rupees) => Math.round(Number(rupees || 0) * 100);
const toRupees = (paise) => Number(paise || 0) / 100;

const env = (k) => String(process.env[k] || "").trim();
export const razorpayKeyId = () => env("RAZORPAY_KEY_ID");
const hasKeys = () => !!razorpayKeyId() && !!env("RAZORPAY_KEY_SECRET");
/** Off until the keys exist AND the switch is on (Razorpay must first enable Magic Checkout on the account). */
export const magicEnabled = () => env("RAZORPAY_MAGIC_ENABLED") === "true" && hasKeys();
/** UPI / cards / net banking on our own checkout page. Magic Checkout replaces it when both are on. */
export const onlineEnabled = () => env("RAZORPAY_ONLINE_ENABLED") === "true" && hasKeys() && !magicEnabled();

export async function rzp(path, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${razorpayKeyId()}:${env("RAZORPAY_KEY_SECRET")}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay ${method} ${path.split("/")[1]} failed (${res.status}): ${json?.error?.description || "unknown error"}`);
  return json;
}

function hmacMatches(payload, secret, signature) {
  if (!secret || typeof signature !== "string") return false;
  const want = Buffer.from(crypto.createHmac("sha256", secret).update(payload).digest("hex"));
  const got = Buffer.from(signature);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
export const validPaymentSignature = (rzpOrderId, paymentId, signature) =>
  hmacMatches(`${rzpOrderId}|${paymentId}`, env("RAZORPAY_KEY_SECRET"), signature);
export const validWebhookSignature = (rawBody, signature) =>
  !!rawBody && hmacMatches(rawBody, env("RAZORPAY_WEBHOOK_SECRET"), signature);

const text = (v, max = 200) => String(v ?? "").trim().slice(0, max);

function addressFrom(customer) {
  const a = customer?.shipping_address || {};
  const digits = text(a.contact || customer?.contact, 20).replace(/\D/g, "");
  const indian = digits.length === 10 || (digits.length === 12 && digits.startsWith("91"));
  return {
    fullName: text(a.name || customer?.name),
    countryCode: indian ? "+91" : "",
    phone: indian ? digits.slice(-10) : digits,
    line1: text(a.line1, 300),
    line2: text(a.line2, 300),
    city: text(a.city),
    state: text(a.state),
    pincode: text(a.zipcode, 12),
    addressType: "Home",
  };
}

/**
 * Ask Razorpay what really happened to an order and record it. Safe to call any number of times and
 * from several places at once (browser return, webhook, clean-up): only one caller wins the update.
 * Returns the Order; checkoutState stays "open" while nothing has been paid or placed.
 */
export async function settleOrder(order) {
  if (order.checkoutState === "placed") {
    return order;
  }
  const rzpOrderId = order.razorpay.orderId;
  let remote = await rzp(`/orders/${rzpOrderId}`);
  let payments = (await rzp(`/orders/${rzpOrderId}/payments`)).items || [];

  // Accounts set to manual capture leave the money only authorised; collect it so the order is really paid.
  const authorised = remote.status === "paid" ? null : payments.find((p) => p.status === "authorized");
  if (authorised) {
    await rzp(`/payments/${authorised.id}/capture`, { method: "POST", body: { amount: authorised.amount, currency: authorised.currency } })
      .catch((e) => console.error("[razorpay] capture:", e.message)); // may already have been captured
    remote = await rzp(`/orders/${rzpOrderId}`);
    payments = (await rzp(`/orders/${rzpOrderId}/payments`)).items || [];
  }

  const paid = remote.status === "paid";
  if (!paid && remote.status !== "placed") return order;

  const payment = paid ? payments.find((p) => p.status === "captured") : payments.find((p) => p.method === "cod");
  const { facts, promoCode } = order.razorpay.standard
    ? { facts: { paymentMethod: "online", paymentStatus: paid ? "paid" : "pending", "razorpay.paymentId": payment?.id || "" }, promoCode: "" }
    : magicFacts(order, remote, payment, paid);

  const settled = await Order.findOneAndUpdate({ _id: order._id, checkoutState: "open" }, { $set: { ...facts, checkoutState: "placed" } }, { new: true });
  if (settled) {
    if (promoCode) await redeemCoupon(promoCode);
    return settled;
  }

  // Paid after the hold had already been released: the stock may be gone, so a person has to decide.
  const late = await Order.findOneAndUpdate(
    { _id: order._id, checkoutState: "expired" },
    { $set: { ...facts, checkoutState: "placed", attention: paid ? "Paid after the order had expired. Refund it in Razorpay or ask the customer to reorder." : "COD order confirmed after it had expired. Contact the customer." } },
    { new: true },
  );
  return late || Order.findById(order._id);
}

/** Magic Checkout collects the address, shipping, COD and coupon in its popup, so they are read back from Razorpay. */
function magicFacts(order, remote, payment, paid) {
  const customer = { ...remote.customer_details };
  customer.contact ||= payment?.contact;
  customer.email ||= payment?.email;
  const address = addressFrom(customer);
  const total = toRupees(payment?.amount ?? remote.amount);
  const facts = {
    amount: total,
    "pricing.total": total,
    "pricing.shipping": toRupees(remote.shipping_fee),
    "pricing.codFee": paid ? 0 : toRupees(remote.cod_fee),
    paymentMethod: paid ? "online" : "cod",
    paymentStatus: paid ? "paid" : "pending",
    "razorpay.paymentId": payment?.id || "",
    address,
    guestName: address.fullName,
    guestEmail: text(customer.email).toLowerCase(),
    guestMobile: address.phone,
  };
  // Razorpay silently shows its standard popup (no address, no shipping fee) if Magic Checkout is not active on the account.
  if (!address.line1 || !address.pincode) facts.attention = "No delivery address received. Contact the customer before sending this order.";
  // A coupon typed inside the popup (one applied in the bag is already priced in and counted).
  const promo = order.pricing.couponCode ? null : (remote.promotions || [])[0];
  const promoCode = text(promo?.code, 20).toUpperCase();
  if (promoCode) {
    facts["pricing.couponCode"] = promoCode;
    facts["pricing.discount"] = toRupees(promo.value);
  }
  return { facts, promoCode };
}

/** Give back the stock and coupon of an unpaid checkout. Checks with Razorpay first, so a paid order is never dropped. */
export async function releaseIfUnpaid(order, { keepAttempted = false } = {}) {
  if (order.razorpay?.orderId) {
    const current = await settleOrder(order);
    if (current.checkoutState !== "open") return current;
    if (keepAttempted) {
      const { items = [] } = await rzp(`/orders/${order.razorpay.orderId}/payments`);
      if (items.some((p) => p.status !== "failed")) return current; // e.g. a UPI request still waiting for approval
    }
  }
  const claimed = await Order.findOneAndUpdate({ _id: order._id, checkoutState: "open" }, { $set: { checkoutState: "expired" } }, { new: true });
  if (claimed) await cancelOrderAndRestock(order._id, { actor: "checkout-expired" });
  return claimed || Order.findById(order._id);
}

/** Release abandoned checkouts. There is no cron on this host, so it runs when someone opens the bag or checkout, pays, or an admin looks. */
export async function sweepAbandoned(limit = 5) {
  const stale = await Order.find({ checkoutState: "open", createdAt: { $lt: new Date(Date.now() - HOLD_MS) } }).sort({ createdAt: 1 }).limit(limit);
  await Promise.all(stale.map((o) => releaseIfUnpaid(o).catch((e) => console.error("[razorpay] sweep:", String(o._id), e.message))));
}
