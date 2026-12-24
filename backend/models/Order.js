import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.Mixed, required: true }, // Number (legacy) or Tile ObjectId string
  title:     { type: String, required: true },
  price:     { type: String, required: true },
  priceNum:  { type: Number, required: true },
  image:     { type: String, default: "" },
  category:  { type: String, default: "" },
  quantity:  { type: Number, required: true, min: 1, default: 1 },
  // Catalogue orders: exact component SKUs/variants actually deducted from inventory
  kind:      { type: String, enum: ["product", "bundle", "legacy"], default: "legacy" },
  slug:      { type: String, default: "" },
  variantLabel: { type: String, default: "" },
  components: [
    {
      sku: String, productSlug: String, name: String, variantLabel: String, quantity: Number, unitPrice: Number,
      _id: false,
    },
  ],
});

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,   // null = guest pre-order
    },
    // For guest pre-orders from SacredJourney CTA
    guestEmail: { type: String, default: "" },
    guestName:  { type: String, default: "" },
    guestMobile:{ type: String, default: "" },

    type: {
      type: String,
      enum: ["preorder", "order"],
      default: "preorder",
    },

    items: [orderItemSchema],

    // Pre-order fixed amount (SacredJourney ₹1,299 CTA)
    amount: { type: Number, required: true },

    status: {
      type: String,
      enum: ["pending", "confirmed", "shipped", "delivered", "cancelled"],
      default: "pending",
    },

    // Shipping address (optional at pre-order stage)
    address: {
      fullName: { type: String, default: "" },
      countryCode: { type: String, default: "+91" },
      phone:    { type: String, default: "" },
      line1:   { type: String, default: "" },
      line2:   { type: String, default: "" },
      city:    { type: String, default: "" },
      state:   { type: String, default: "" },
      pincode: { type: String, default: "" },
      addressType: { type: String, enum: ["Home", "Office"], default: "Home" },
    },

    // Price breakdown for checkout orders
    pricing: {
      subtotal: { type: Number, default: 0 },
      discount: { type: Number, default: 0 },       // coupon discount (₹)
      mrpTotal: { type: Number, default: 0 },       // sum of MRPs at order time
      productDiscount: { type: Number, default: 0 }, // MRP − selling price
      couponCode: { type: String, default: "" },
      donation: { type: Number, default: 0 },
      shipping: { type: Number, default: 0 },
      codFee:   { type: Number, default: 0 },
      total:    { type: Number, default: 0 },
    },

    paymentMethod: { type: String, enum: ["cod", "online"], default: "cod" },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },

    // Online checkout: "open" = popup started, stock held, nothing paid yet; "expired" = abandoned, stock returned.
    // Only "placed" orders are real orders. (Orders from before this field count as placed.)
    checkoutState: { type: String, enum: ["placed", "open", "expired"], default: "placed", index: true },
    razorpay: {
      orderId: { type: String, index: true, sparse: true },
      paymentId: { type: String, default: "" },
      // true = normal Razorpay popup: address and shipping were taken on our own checkout page
      standard: { type: Boolean, default: false },
    },
    // Something a person must act on (e.g. a refund); shown in the admin
    attention: { type: String, default: "" },

    notes: { type: String, default: "" },

    // Set once when a cancelled order has had its component stock returned (prevents double restock)
    stockRestored: { type: Boolean, default: false },

    // Soft-hide from the customer's My Orders list (order kept for inventory / admin)
    hiddenFromUser: { type: Boolean, default: false },
  },
  { timestamps: true }
);

/** Query filter: real orders only (hides unpaid online checkouts). */
export const PLACED = { checkoutState: { $nin: ["open", "expired"] } };

export default mongoose.model("Order", orderSchema);
