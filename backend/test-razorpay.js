// Run: node test-razorpay.js — throwaway local database and a fake Razorpay. Never touches real data or the network.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import mongoose from "mongoose";

Object.assign(process.env, { RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "sec", RAZORPAY_WEBHOOK_SECRET: "hook", RAZORPAY_MAGIC_ENABLED: "true", JWT_SECRET: "test", CLIENT_URL: "https://shop.test" });
await mongoose.connect("mongodb://127.0.0.1:27017/bhava_razorpay_test");
await mongoose.connection.dropDatabase();

const { syncCatalog, cancelOrderAndRestock } = await import("./services/catalogService.js");
const { sweepAbandoned } = await import("./services/razorpayService.js");
const { getCustomers } = await import("./controllers/orderController.js");
const { default: routes } = await import("./routes/razorpayRoutes.js");
const { default: jwt } = await import("jsonwebtoken");
const { default: Order } = await import("./models/Order.js");
const { default: User } = await import("./models/User.js");
const { default: Coupon } = await import("./models/Coupon.js");
const { default: Inventory } = await import("./models/Inventory.js");
const { default: RateLimit } = await import("./models/RateLimit.js");
await syncCatalog();
await Inventory.updateMany({}, { $set: { stock: 10 } });

// Fake Razorpay
const remote = new Map();
let down = false, seq = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  if (!String(url).startsWith("https://api.razorpay.com/")) return realFetch(url, o);
  const reply = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (down) return reply({ error: { description: "down" } }, 500);
  const path = new URL(url).pathname.replace("/v1", "");
  if (path === "/orders") { const r = { ...JSON.parse(o.body), id: `order_${++seq}`, status: "created", payments: [] }; remote.set(r.id, r); return reply(r); }
  const cap = path.match(/^\/payments\/(\w+)\/capture$/);
  if (cap) { for (const r of remote.values()) for (const p of r.payments) if (p.id === cap[1]) { p.status = "captured"; r.status = "paid"; } return reply({}); }
  const [, id, pay] = path.match(/^\/orders\/(\w+)(\/payments)?$/);
  return reply(pay ? { items: remote.get(id).payments } : remote.get(id));
};
const customer = { contact: "+919876543210", email: "G@x.com", shipping_address: { name: "Guest One", line1: "12 Test Street", city: "Pune", state: "Maharashtra", zipcode: "411001", country: "in" } };
const settle = (id, status, extra = {}, pstatus) => {
  const r = remote.get(id);
  const amount = r.amount + (extra.shipping_fee || 0) + (extra.cod_fee || 0) - (extra.promotions?.[0]?.value || 0);
  Object.assign(r, { status, customer_details: customer, ...extra });
  r.payments = [{ id: `pay_${id.slice(6)}`, amount, currency: "INR", method: status === "placed" ? "cod" : "upi", status: pstatus || (status === "paid" ? "captured" : "pending") }];
  return r.payments[0].id;
};

const app = express();
app.use(express.json({ verify: (req, _r, b) => { if (req.originalUrl.startsWith("/api/payments/razorpay/webhook")) req.rawBody = b; } }));
app.use("/api/payments/razorpay", routes);
const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
const base = `http://127.0.0.1:${server.address().port}/api/payments/razorpay`;
const post = async (p, body, headers = {}) => { const r = await realFetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const sign = (id, pay) => crypto.createHmac("sha256", "sec").update(`${id}|${pay}`).digest("hex");
const stock = async () => (await Inventory.findOne({ sku: "SN-DIS-GUG" })).stock;
const item = { kind: "product", slug: "sacred-notes-discovery", variant: "guggal", quantity: 1 };
const create = async (extra = {}) => { await RateLimit.deleteMany({}); return post("/order", { items: [item], ...extra }); };
const ids = (c) => ({ orderId: c.orderId, razorpayOrderId: c.razorpayOrderId });
let n = 0; const ok = (m) => { n++; console.log("  ✓", m); };

let c = (await create()).body;
assert.equal(c.success, true, JSON.stringify(c));
assert.equal(await stock(), 9);
assert.equal(remote.get(c.razorpayOrderId).amount, 25100);
assert.equal(remote.get(c.razorpayOrderId).line_items_total, 25100);
assert.ok(!JSON.stringify(c).includes("sec"));
ok("guest can start checkout; stock held; amount in paise without shipping; secret not exposed");

let r = await post("/shipping-info", { order_id: c.orderId, addresses: [{ id: "0", zipcode: "411001", country: "in" }, { id: "1", zipcode: "10001", country: "us" }] });
assert.equal(r.body.addresses[0].shipping_methods[0].shipping_fee, 5000);
assert.equal(r.body.addresses[0].shipping_methods[0].cod, true);
assert.equal(r.body.addresses[1].shipping_methods[0].serviceable, false);
ok("shipping info: ₹50 fee and COD in India, not serviceable abroad");

r = await post("/verify", { ...ids(c), paymentId: "pay_x", signature: "bad" });
assert.equal(r.status, 400);
r = await post("/verify", { ...ids(c), paymentId: "pay_x", signature: sign(c.razorpayOrderId, "pay_x") });
assert.equal(r.status, 202); assert.equal((await Order.findById(c.orderId)).checkoutState, "open");
ok("forged signature refused; unpaid order stays unconfirmed");

let pay = settle(c.razorpayOrderId, "paid", { shipping_fee: 5000 });
const v = { ...ids(c), paymentId: pay, signature: sign(c.razorpayOrderId, pay) };
r = await post("/verify", v);
assert.equal(r.body.total, 301); assert.equal(r.body.paymentMethod, "online");
await post("/verify", v); await post("/release", ids(c));
let o = await Order.findById(c.orderId);
assert.deepEqual([o.paymentStatus, o.guestMobile, o.guestEmail, o.address.pincode, o.pricing.shipping, o.status], ["paid", "9876543210", "g@x.com", "411001", 50, "pending"]);
assert.equal(await stock(), 9);
ok("paid order recorded once with address and mobile; repeat calls change nothing");

await cancelOrderAndRestock(o._id);
assert.match((await Order.findById(o._id)).attention, /Refund/); assert.equal(await stock(), 10);
ok("cancelling a paid order restocks and flags the refund");

await Coupon.create({ code: "SAVE20", type: "flat", value: 20, perUserLimit: 1 });
c = (await create()).body;
r = await post("/promotions", { order_id: c.orderId }); assert.equal(r.body.promotions[0].code, "SAVE20");
r = await post("/apply-promotion", { order_id: c.orderId, code: "save20", contact: "+919876543210" }); assert.equal(r.body.promotion.value, 2000);
settle(c.razorpayOrderId, "placed", { shipping_fee: 5000, promotions: [{ code: "SAVE20", value: 2000 }] });
const hook = JSON.stringify({ event: "order.placed", payload: { order: { entity: { id: c.razorpayOrderId } } } });
assert.equal((await post("/webhook", hook, { "x-razorpay-signature": "nope" })).status, 400);
const sig = { "x-razorpay-signature": crypto.createHmac("sha256", "hook").update(hook).digest("hex") };
await Promise.all([post("/webhook", hook, sig), post("/webhook", hook, sig)]);
o = await Order.findById(c.orderId);
assert.deepEqual([o.checkoutState, o.paymentMethod, o.paymentStatus, o.amount, o.pricing.couponCode], ["placed", "cod", "pending", 281, "SAVE20"]);
assert.equal((await Coupon.findOne({ code: "SAVE20" })).usedCount, 1);
ok("COD order recorded by signed webhook alone; popup coupon counted once; unsigned webhook refused");

c = (await create()).body;
r = await post("/apply-promotion", { order_id: c.orderId, code: "SAVE20", contact: "9876543210" });
assert.equal(r.status, 400); assert.match(r.body.failure_reason, /already used/);
await post("/release", ids(c));
assert.equal(await stock(), 9); assert.equal((await Order.findById(c.orderId)).checkoutState, "expired");
ok("per-customer coupon limit works for guests by mobile; closing the popup returns stock");

pay = settle(c.razorpayOrderId, "paid", { shipping_fee: 5000 });
await post("/verify", { ...ids(c), paymentId: pay, signature: sign(c.razorpayOrderId, pay) });
o = await Order.findById(c.orderId);
assert.equal(o.paymentStatus, "paid"); assert.match(o.attention, /expired/);
ok("payment arriving after expiry is kept and flagged, never lost");

const old = async (id) => Order.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - 3600e3) } });
await Coupon.updateOne({ code: "SAVE20" }, { perUserLimit: 0 });
c = (await create({ couponCode: "SAVE20" })).body;
assert.equal(c.showCoupons, false); assert.equal(remote.get(c.razorpayOrderId).amount, 23100);
const c2 = (await create()).body;
settle(c2.razorpayOrderId, "attempted", { shipping_fee: 5000 }, "authorized");
await old(c.orderId); await old(c2.orderId);
down = true; await sweepAbandoned();
assert.equal((await Order.findById(c.orderId)).checkoutState, "open");
down = false; await sweepAbandoned();
assert.equal((await Order.findById(c.orderId)).checkoutState, "expired");
assert.equal((await Coupon.findOne({ code: "SAVE20" })).usedCount, 1);
assert.equal((await Order.findById(c2.orderId)).paymentStatus, "paid");
ok("clean-up releases abandoned stock and coupon, captures authorised payments, and waits if Razorpay is down");

const s0 = await stock();
down = true; r = await create({ couponCode: "SAVE20" }); down = false;
assert.equal(r.status, 502); assert.equal(await stock(), s0);
assert.equal((await Coupon.findOne({ code: "SAVE20" })).usedCount, 1);
ok("Razorpay failing at the start leaves stock and coupon untouched");

c = (await create()).body;
pay = settle(c.razorpayOrderId, "paid", { customer_details: null });
Object.assign(remote.get(c.razorpayOrderId).payments[0], { contact: "+919000000001", email: "std@x.com" });
r = await post("/verify", { ...ids(c), paymentId: pay, signature: sign(c.razorpayOrderId, pay) });
o = await Order.findById(c.orderId);
assert.deepEqual([o.paymentStatus, o.guestMobile, o.guestEmail, o.amount], ["paid", "9000000001", "std@x.com", 251]); assert.match(o.attention, /No delivery address/);
await Order.deleteOne({ _id: o._id });
ok("paid order without an address is kept, keeps the payer's phone, and is flagged for the admin");

const u = await User.create({ name: "Reg User", email: "r@x.com", password: "secret12" });
await User.create({ name: "No Orders", email: "n@x.com", password: "secret12" });
await Order.create({ userId: u._id, type: "order", items: [], amount: 100, address: { phone: "9876543210" } });
await Order.create({ guestMobile: "9123456789", guestName: "Two", items: [], amount: 50 });
const auth = { Authorization: `Bearer ${jwt.sign({ id: String(u._id) }, process.env.JWT_SECRET)}` };
const address = { fullName: "Reg User", phone: "9876500000", line1: "5 Lake Road", city: "Jaipur", state: "Rajasthan", pincode: "302021", addressType: "Office" };
const std = async (extra = {}, headers = auth) => { await RateLimit.deleteMany({}); return post("/order", { standard: true, items: [item], address, notes: "Ring bell", ...extra }, headers); };
assert.equal((await std()).status, 503);
process.env.RAZORPAY_MAGIC_ENABLED = "false"; process.env.RAZORPAY_ONLINE_ENABLED = "true";
r = await realFetch(base + "/config").then((x) => x.json()); assert.deepEqual([r.enabled, r.online], [false, true]);
assert.equal((await create()).status, 503);
assert.equal((await std({}, {})).status, 401);
assert.equal((await std({ address: { ...address, pincode: "1" } })).status, 400);
const s1 = await stock();
c = (await std()).body;
assert.deepEqual([remote.get(c.razorpayOrderId).amount, remote.get(c.razorpayOrderId).line_items, await stock()], [30100, undefined, s1 - 1]);
pay = settle(c.razorpayOrderId, "paid", { customer_details: null });
r = await post("/verify", { ...ids(c), paymentId: pay, signature: sign(c.razorpayOrderId, pay) });
o = await Order.findById(c.orderId);
assert.deepEqual([r.body.total, r.body.city, o.amount, o.pricing.shipping, o.paymentStatus, o.checkoutState, o.address.line1, o.address.addressType, o.notes, o.attention, o.razorpay.paymentId], [301, "Jaipur", 301, 50, "paid", "placed", "5 Lake Road", "Office", "Ring bell", "", pay]);
ok("normal popup: login and address required; ₹301 with shipping charged; our address, notes and total kept");

c = (await std({ couponCode: "SAVE20" })).body;
assert.equal(remote.get(c.razorpayOrderId).amount, 28100);
await post("/release", ids(c));
assert.equal(await stock(), s1 - 1); assert.equal((await Coupon.findOne({ code: "SAVE20" })).usedCount, 1);
c = (await std()).body; await old(c.orderId); await realFetch(base + "/config");
assert.equal((await Order.findById(c.orderId)).checkoutState, "expired"); assert.equal(await stock(), s1 - 1);
ok("normal popup: closing it, or abandoning the tab, returns stock and coupon");
await Order.deleteMany({ "razorpay.standard": true });

let out; await getCustomers({}, { json: (b) => { out = b; }, status() { return this; } });
assert.deepEqual(out.customers.map((x) => [x.name, x.type]).sort(), [["Guest One", "guest"], ["No Orders", "registered"], ["Reg User", "registered"], ["Two", "guest"]]);
assert.ok(!JSON.stringify(out).includes("password"));
ok("admin list: each registered user and each guest mobile is separate; abandoned checkouts hidden");

await mongoose.connection.dropDatabase(); await mongoose.disconnect(); server.close();
console.log(`\nAll ${n} checks passed.`);
