import { useEffect, useState } from "react";

const API = `${import.meta.env.VITE_API_URL || "http://localhost:5000"}/api/payments/razorpay`;
const MAGIC_SCRIPT = "https://checkout.razorpay.com/v1/magic-checkout.js";
const STANDARD_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

/** What the server has switched on: { magic, online }. Both false until it answers. */
export function useRazorpay() {
  const [state, setState] = useState({ magic: false, online: false });
  useEffect(() => {
    let live = true;
    fetch(`${API}/config`).then((r) => r.json()).then((j) => live && setState({ magic: j.enabled === true, online: j.online === true })).catch(() => {});
    return () => { live = false; };
  }, []);
  return state;
}

const scripts = {};
function loadScript(src) {
  scripts[src] ||= new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.onload = resolve;
    el.onerror = () => {
      scripts[src] = null;
      el.remove();
      reject(new Error("Could not load the payment window. Please check your internet and try again."));
    };
    document.head.appendChild(el);
  });
  return scripts[src];
}

async function post(path, body, token) {
  let res, json;
  try {
    res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    json = await res.json();
  } catch {
    throw new Error("Unable to connect. Please check your internet and try again.");
  }
  if (!res.ok || !json.success) throw Object.assign(new Error(json.message || "Something went wrong. Please try again."), { status: res.status });
  return json;
}

/**
 * Opens Razorpay Magic Checkout. No login needed: Razorpay collects the mobile number, address and payment.
 * Resolves to null if the customer closes it, or to the server's order summary ({ pending: true } if still confirming).
 */
export async function payWithMagic({ items, couponCode, donation }) {
  await loadScript(MAGIC_SCRIPT);
  const body = { items, couponCode, donation };
  const token = localStorage.getItem("bhava_token");
  let user = null;
  try { user = JSON.parse(localStorage.getItem("bhava_user") || "null"); } catch { /* guest */ }

  let order;
  try {
    order = await post("/order", body, token);
  } catch (e) {
    if (e.status !== 401 || !token) throw e;
    localStorage.removeItem("bhava_token"); // expired login: carry on as a guest
    user = null;
    order = await post("/order", body);
  }
  return openPopup(order, {
    one_click_checkout: true,
    show_coupons: order.showCoupons,
    prefill: user ? { name: user.name || "", email: user.email || "" } : {},
  });
}

/**
 * Opens the normal Razorpay popup (UPI, cards, net banking) from our checkout page, for a signed-in customer.
 * Same results as payWithMagic. A failed start throws an error with .status (401 = login expired).
 */
export async function payOnline({ items, couponCode, donation, address, notes, email }) {
  await loadScript(STANDARD_SCRIPT);
  const order = await post("/order", { standard: true, items, couponCode, donation, address, notes }, localStorage.getItem("bhava_token"));
  return openPopup(order, {
    prefill: { name: address.fullName, email: email || "", contact: `${address.countryCode || "+91"}${address.phone}` },
  });
}

function openPopup(order, options) {
  const ids = { orderId: order.orderId, razorpayOrderId: order.razorpayOrderId };
  return new Promise((resolve, reject) => {
    let done = false;
    try {
      new window.Razorpay({
        key: order.key,
        name: "Bhava",
        order_id: order.razorpayOrderId,
        timeout: order.timeout,
        theme: { color: "#4A0B1D" },
        ...options,
        handler: (r) => {
          done = true;
          post("/verify", { ...ids, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature })
            .then(resolve)
            // Razorpay reported success, so never show this as a failed payment; the webhook records it.
            .catch(() => resolve({ pending: true, orderId: order.orderId }));
        },
        modal: {
          ondismiss: () => {
            if (done) return;
            post("/release", ids).catch(() => {});
            resolve(null);
          },
        },
      }).open();
    } catch {
      post("/release", ids).catch(() => {});
      reject(new Error("Could not open the payment window. Please try again."));
    }
  });
}
