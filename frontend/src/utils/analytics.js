const dl = () => {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  return window.dataLayer;
};

// ── Meta Pixel (standard events) — mirrors the GA4 dataLayer events below ──
// content_ids MUST equal the g:id of the Meta catalogue feed (/meta-feed.xml, built by
// backend/services/metaFeedService.js → metaId): a product is its slug, a collection is "bundle:<slug>".
// The fragrance a shopper picks is NOT part of the id — the feed lists one item per product.
// (GA4 keeps its own, more detailed item_id; only the Pixel payload uses metaId.)
export const metaId = (kind, slug) => (kind === "bundle" ? `bundle:${slug}` : slug);
const fb = (name, data, eventID) => {
  try {
    if (typeof window === "undefined" || typeof window.fbq !== "function") return;
    window.fbq("track", name, data, eventID ? { eventID } : undefined);
  } catch { /* tracking must never break the shop */ }
};
/** Pixel `contents` for a list of { id, quantity, price } — the same catalogue id on several lines (two fragrances of one product) is merged. */
const fbContents = (lines) => {
  const byId = new Map();
  for (const l of lines || []) {
    const cur = byId.get(l.id);
    if (cur) cur.quantity += l.quantity || 1;
    else byId.set(l.id, { id: l.id, quantity: l.quantity || 1, item_price: l.price });
  }
  return [...byId.values()];
};
const fbIds = (lines) => fbContents(lines).map((c) => c.id);
const fbCount = (lines) => (lines || []).reduce((n, l) => n + (l.quantity || 1), 0);
/** Cart line → Pixel line */
const fbLine = (i) => ({ id: metaId(i.kind, i.slug), quantity: i.quantity || 1, price: i.priceNum });

export function searchEvent(query) {
  const q = String(query || "").trim().slice(0, 100);
  if (!q) return;
  dl()?.push({ event: "search", search_term: q });
  fb("Search", { search_string: q });
}

export const clearEcommerce = () => {
  dl()?.push({ ecommerce: null });
};

const itemFromProduct = (p, variantKey, quantity = 1) => ({
  item_id: variantKey ? `${p.slug}:${variantKey}` : p.slug,
  item_name: p.name,
  item_category: p.category,
  item_variant: variantKey && p.mode !== "none" ? variantKey : undefined,
  price: p.price,
  quantity,
});

/** `meta: false` skips the Pixel ViewContent (used when only the fragrance changed — same catalogue item, already reported). */
export function viewItem(p, variantKey, { meta = true } = {}) {
  clearEcommerce();
  const item = itemFromProduct(p, variantKey);
  dl()?.push({ event: "view_item", ecommerce: { currency: "INR", value: p.price, items: [item] } });
  if (!meta) return;
  const line = { id: metaId("product", p.slug), quantity: 1, price: p.price };
  fb("ViewContent", { content_type: "product", content_ids: [line.id], content_name: p.name, content_category: p.category, contents: fbContents([line]), value: p.price, currency: "INR" });
}

export function selectItem(p, variantKey) {
  clearEcommerce();
  dl()?.push({ event: "select_item", ecommerce: { currency: "INR", items: [itemFromProduct(p, variantKey)] } });
}

export function addToCartEvent(line) {
  clearEcommerce();
  const item = {
    item_id: line.kind === "bundle" ? `bundle:${line.slug}` : `${line.slug}:${line.variant || ""}`,
    item_name: line.title,
    item_variant: line.variantLabel || line.variant,
    price: line.priceNum,
    quantity: line.quantity || 1,
  };
  const value = (line.priceNum || 0) * (line.quantity || 1);
  dl()?.push({ event: "add_to_cart", ecommerce: { currency: "INR", value, items: [item] } });
  fb("AddToCart", { content_type: "product", content_ids: [metaId(line.kind, line.slug)], content_name: line.title, contents: fbContents([fbLine(line)]), value, currency: "INR" });
  if (line.kind === "bundle") {
    dl()?.push({
      event: "bundle_select",
      bundle_slug: line.slug,
      value: line.priceNum,
      bracelets: line.selection?.bracelets || [],
      fragrance: line.selection?.fragrance || null,
      camphor: line.selection?.camphor || null,
      pair: line.selection?.pair || null,
    });
  }
}

export function viewCart(items, value) {
  clearEcommerce();
  dl()?.push({
    event: "view_cart",
    ecommerce: {
      currency: "INR",
      value,
      items: (items || []).map((i) => ({
        item_id: i.kind === "bundle" ? `bundle:${i.slug}` : `${i.slug}:${i.variant || ""}`,
        item_name: i.title,
        price: i.priceNum,
        quantity: i.quantity,
      })),
    },
  });
}

export function beginCheckout(items, value) {
  clearEcommerce();
  const mapped = (items || []).map((i) => ({
    item_id: i.kind === "bundle" ? `bundle:${i.slug}` : `${i.slug}:${i.variant || ""}`,
    item_name: i.title,
    price: i.priceNum,
    quantity: i.quantity,
  }));
  dl()?.push({ event: "begin_checkout", ecommerce: { currency: "INR", value, items: mapped } });
  const fbLines = (items || []).map(fbLine);
  fb("InitiateCheckout", { content_type: "product", content_ids: fbIds(fbLines), contents: fbContents(fbLines), num_items: fbCount(fbLines), value, currency: "INR" });
}

export function bundleView(b, price) {
  dl()?.push({ event: "bundle_view", bundle_slug: b.slug, value: price });
  const line = { id: metaId("bundle", b.slug), quantity: 1, price };
  fb("ViewContent", { content_type: "product", content_ids: [line.id], content_name: b.name, content_category: "Collection", contents: fbContents([line]), value: price, currency: "INR" });
}

const PURCHASE_KEY = "bhava_ga4_purchases";

export function purchaseOnce(orderId, { value, shipping = 0, items = [] }) {
  const id = String(orderId || "");
  if (!id) return;
  let seen = [];
  try { seen = JSON.parse(sessionStorage.getItem(PURCHASE_KEY) || "[]"); } catch { seen = []; }
  if (seen.includes(id)) return;
  seen.push(id);
  sessionStorage.setItem(PURCHASE_KEY, JSON.stringify(seen.slice(-50)));
  clearEcommerce();
  dl()?.push({
    event: "purchase",
    ecommerce: {
      transaction_id: id,
      currency: "INR",
      value,
      shipping,
      items,
    },
  });
  // eventID = order id, so a future server-side (Conversions API) purchase can be deduplicated against this one
  // The order API already returns item_id in catalogue form (product slug / "bundle:<slug>") — see orderController checkout
  const fbLines = items.map((i) => ({ id: i.item_id, quantity: i.quantity || 1, price: i.price }));
  fb("Purchase", { content_type: "product", content_ids: fbIds(fbLines), contents: fbContents(fbLines), num_items: fbCount(fbLines), value, currency: "INR" }, `purchase_${id}`);
}
