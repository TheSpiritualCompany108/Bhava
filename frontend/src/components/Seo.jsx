import { useEffect } from "react";

function upsertMeta(attr, key, content) {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel, href) {
  if (!href) return;
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function upsertJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!data) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

/**
 * `meta`: extra <meta property="…"> tags as [property, content] pairs (e.g. the product:* tags Meta's
 * catalogue reads). Unlike the shared og/twitter tags they are removed when the page is left, so a
 * product's price / id never lingers on another page.
 */
export default function Seo({ title, description, canonical, image, jsonLd, type = "website", noindex = false, meta }) {
  const json = jsonLd ? JSON.stringify(jsonLd) : "";
  const extra = meta ? JSON.stringify(meta.filter(([k, v]) => k && v !== undefined && v !== null && v !== "")) : "";
  useEffect(() => {
    if (!extra) return undefined;
    const els = JSON.parse(extra).map(([property, content]) => {
      const el = document.createElement("meta");
      el.setAttribute("property", property);
      el.setAttribute("content", String(content));
      el.dataset.seoExtra = "1";
      document.head.appendChild(el);
      return el;
    });
    return () => els.forEach((el) => el.remove());
  }, [extra]);
  useEffect(() => {
    const prev = document.title;
    if (title) document.title = title;
    upsertMeta("name", "description", description);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:type", type);
    upsertMeta("property", "og:image", image);
    upsertMeta("property", "og:url", canonical);
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", image);
    upsertLink("canonical", canonical);
    upsertJsonLd("bhava-jsonld", json ? JSON.parse(json) : null);
    // The app is a SPA, so unknown URLs answer HTTP 200; noindex stops them being indexed as soft-404s.
    if (noindex) upsertMeta("name", "robots", "noindex, follow");
    return () => {
      document.title = prev;
      if (noindex) document.head.querySelector('meta[name="robots"]')?.remove();
    };
  }, [title, description, canonical, image, json, type, noindex]);
  return null;
}

// One canonical host everywhere (matches robots.txt, sitemap and the JSON-LD in index.html); falls back to the current origin on localhost.
export const siteOrigin = () => {
  const fixed = import.meta.env.VITE_SITE_URL;
  if (fixed) return String(fixed).replace(/\/+$/, "");
  return typeof window !== "undefined" ? window.location.origin : "https://www.bhavaglobal.com";
};

const BRAND = "Bhava Global";

/**
 * Head tags + JSON-LD for one catalogue item, in the vocabulary Meta's catalogue / Pixel microdata read.
 * `id` must be the item's g:id in /meta-feed.xml (see utils/analytics.js → metaId). Prices follow the feed:
 * with an MRP above the selling price, price = MRP and sale_price = what the shopper pays.
 */
export function productMeta({ id, name, description, url, image, images = [], price, mrp = 0, inStock, category }) {
  const onSale = mrp > price;
  const amount = (n) => Number(n).toFixed(2);
  const pics = [...new Set([image, ...images].filter(Boolean))];
  return {
    meta: [
      ["product:retailer_item_id", id],
      ["product:price:amount", amount(onSale ? mrp : price)],
      ["product:price:currency", "INR"],
      ...(onSale ? [["product:sale_price:amount", amount(price)], ["product:sale_price:currency", "INR"]] : []),
      ["product:availability", inStock ? "in stock" : "out of stock"],
      ["product:condition", "new"],
      ["product:brand", BRAND],
      ["product:category", category],
    ],
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Product",
      name,
      description,
      image: pics.length > 1 ? pics : pics[0],
      sku: id,
      productID: id,
      url,
      brand: { "@type": "Brand", name: BRAND },
      category,
      offers: {
        "@type": "Offer",
        url,
        priceCurrency: "INR",
        price: amount(price),
        itemCondition: "https://schema.org/NewCondition",
        availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      },
    },
  };
}

export function clipDesc(text, fallback) {
  const raw = String(text || fallback || "").replace(/\s+/g, " ").trim();
  if (raw.length <= 160) return raw;
  return `${raw.slice(0, 157).trim()}…`;
}
