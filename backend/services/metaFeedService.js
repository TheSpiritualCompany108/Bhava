// Meta Commerce Manager product feed (RSS 2.0 + Google namespace).
// Built from the SAME catalogue the storefront reads (MongoDB via loadCtx/loadStock), so a product
// or collection added in Admin appears in the feed on its own — nothing is listed by hand here.
//
// g:id rule (must equal the Meta Pixel content_ids, see frontend/src/utils/analytics.js → metaId):
//   product    → its slug            e.g. "sacred-notes-discovery"
//   collection → "bundle:" + slug    e.g. "bundle:the-classic-pair"
// Slugs can never be changed after creation, so these ids are stable.
import sharp from "sharp";
import { loadCtx, loadStock } from "./catalogService.js";
import { availabilityFor, bundlePrice, mrpOf } from "../data/catalog.js";

export const FEED_BRAND = "Bhava Global";
const DEFAULT_SITE = "https://www.bhavaglobal.com";

// Google product taxonomy per storefront category. A category that is not listed (e.g. one created
// later in Admin) falls back to the general home-fragrance path, so new products are never dropped.
const GOOGLE_CATEGORY = {
  "incense-sticks": "Home & Garden > Decor > Home Fragrances > Incense",
  "bamboo-less-incense": "Home & Garden > Decor > Home Fragrances > Incense",
  "incense-cones": "Home & Garden > Decor > Home Fragrances > Incense",
  "sambrani-camphor": "Home & Garden > Decor > Home Fragrances > Incense",
  "sacred-beads": "Apparel & Accessories > Jewelry > Bracelets",
};
const GOOGLE_CATEGORY_DEFAULT = "Home & Garden > Decor > Home Fragrances";

export const metaId = (kind, slug) => (kind === "bundle" ? `bundle:${slug}` : slug);

const trimSlash = (s) => String(s || "").trim().replace(/\/+$/, "");
export const feedOrigins = (req) => ({
  site: trimSlash(process.env.SITE_URL) || DEFAULT_SITE,
  api: trimSlash(process.env.PUBLIC_API_URL) || `${req.protocol}://${req.get("host")}`,
});

/** Same rule as the storefront's imgSrc(): /uploads lives on the API host, everything else on the site. */
function absoluteImage(url, { site, api }) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return encodeURI(decodeURI(u)).replace(/^http:\/\//i, "https://");
  const path = u.startsWith("/") ? u : `/${u}`;
  return encodeURI(`${path.startsWith("/uploads") ? api : site}${path}`);
}

const isJpegOrPng = (url) => /\.(jpe?g|png)(\?.*)?$/i.test(url);
const shortHash = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

const plainText = (v, max = 5000) =>
  String(v ?? "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#0?39;/g, "'")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const xml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const money = (n) => `${Number(n).toFixed(2)} INR`;

/** Every sellable storefront item (same filters as GET /api/catalog), with raw image sources. */
export async function loadFeedEntries() {
  const [ctx, stock] = await Promise.all([loadCtx(), loadStock()]);
  const avail = availabilityFor(stock, ctx);
  const catLabel = Object.fromEntries((ctx.categories || []).map((c) => [c.id, c.label]));
  const entries = [];

  for (const p of ctx.products) {
    if (!(p.price > 0)) continue;
    const mrp = mrpOf(p);
    entries.push({
      kind: "product", slug: p.slug, id: metaId("product", p.slug), path: `/product/${p.slug}`,
      title: p.name,
      description: p.description || p.seoDescription || p.tagline || p.pack || p.name,
      images: [p.image, ...(p.gallery || [])].filter(Boolean),
      inStock: Object.values(avail.products[p.slug] || {}).some(Boolean),
      price: p.price, mrp: mrp > p.price ? mrp : 0,
      googleCategory: GOOGLE_CATEGORY[p.category] || GOOGLE_CATEGORY_DEFAULT,
      productType: [catLabel[p.category] || p.category, p.format].filter(Boolean).join(" > "),
    });
  }

  for (const b of ctx.bundles) {
    const price = bundlePrice(ctx, b);
    if (price === null || !(price > 0)) continue;
    const mrp = bundlePrice(ctx, b, undefined, mrpOf) || 0;
    const parts = b.components.map((c) => (c.bracelet ? null : ctx.getProduct(c.product))).filter(Boolean);
    const onlyBeads = b.components.every((c) => c.bracelet || ctx.getProduct(c.product)?.mode === "none");
    // A collection without its own photo borrows its first component's packshot (or any bracelet's)
    const fallback = parts.find((p) => p.image)?.image || ctx.getProduct(ctx.bracelets[0])?.image || "";
    entries.push({
      kind: "bundle", slug: b.slug, id: metaId("bundle", b.slug), path: `/collection/${b.slug}`,
      title: b.name,
      description: b.description || b.tagline || b.name,
      images: [b.image || fallback, ...(b.gallery || [])].filter(Boolean),
      inStock: !!avail.bundles[b.slug]?.available,
      price, mrp: mrp > price ? mrp : 0,
      googleCategory: onlyBeads ? GOOGLE_CATEGORY["sacred-beads"] : GOOGLE_CATEGORY["incense-sticks"],
      productType: ["Curated Collections", b.group].filter(Boolean).join(" > "),
    });
  }
  return entries;
}

/** Public https URL for image n of an entry. Non-JPEG/PNG sources (the shop uploads WebP) go through the JPEG converter below. */
function feedImageUrl(entry, n, origins) {
  const src = absoluteImage(entry.images[n], origins);
  if (!src) return "";
  if (isJpegOrPng(src)) return src;
  return `${origins.api}/meta-feed/image/${entry.kind}/${entry.slug}/${n}.jpg?v=${shortHash(src)}`;
}

export async function buildMetaFeedXml(origins) {
  const entries = await loadFeedEntries();
  const items = entries
    .filter((e) => e.images.length > 0) // Meta rejects items without an image
    .map((e) => {
      const tags = [
        ["g:id", e.id],
        ["g:title", plainText(e.title, 150)],
        ["g:description", plainText(e.description)],
        ["g:link", `${origins.site}${e.path}`],
        ["g:image_link", feedImageUrl(e, 0, origins)],
        ...e.images.slice(1, 11).map((_, i) => ["g:additional_image_link", feedImageUrl(e, i + 1, origins)]),
        ["g:availability", e.inStock ? "in stock" : "out of stock"],
        ["g:condition", "new"],
        // With an MRP set above the selling price: g:price = MRP, g:sale_price = what the shopper pays
        ["g:price", money(e.mrp || e.price)],
        ...(e.mrp ? [["g:sale_price", money(e.price)]] : []),
        ["g:brand", FEED_BRAND],
        ["g:google_product_category", e.googleCategory],
        ["g:product_type", e.productType],
      ].filter(([, v]) => v);
      return `    <item>\n${tags.map(([k, v]) => `      <${k}>${xml(v)}</${k}>`).join("\n")}\n    </item>`;
    });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${xml(FEED_BRAND)}</title>`,
    `    <link>${xml(origins.site)}</link>`,
    `    <description>${xml(`${FEED_BRAND} product catalogue`)}</description>`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

/**
 * JPEG copy of one catalogue image, for the feed. The source URL always comes from the database
 * (looked up by kind/slug/index) — never from the request — so this cannot be used to fetch arbitrary URLs.
 */
export async function feedImageJpeg(kind, slug, index, origins) {
  const entry = (await loadFeedEntries()).find((e) => e.kind === kind && e.slug === slug);
  const src = entry && absoluteImage(entry.images[index], origins);
  if (!src) return null;

  const r = await fetch(src, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const input = Buffer.from(await r.arrayBuffer());
  if (input.length > 20 * 1024 * 1024) return null;

  const base = sharp(input, { failOn: "none" }).rotate().flatten({ background: "#ffffff" });
  const { width = 0, height = 0 } = await sharp(input, { failOn: "none" }).metadata();
  const shortSide = Math.min(width, height);
  // Meta wants at least 500×500: small sources are enlarged to 600 on the short side, large ones capped at 1600
  const resized = shortSide > 0 && shortSide < 600
    ? base.resize({ width: width <= height ? 600 : undefined, height: height < width ? 600 : undefined })
    : base.resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true });
  return resized.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}
