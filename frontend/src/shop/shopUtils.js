// Shared helpers for catalogue UI. Money rules live on the server; these are display helpers only.
export const MAX_LINE_QTY = 20;
export const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

export const shippingCopy = (shipping) => (Number(shipping.fee) === 0
  ? "Free shipping on every order"
  : `${inr(shipping.fee)} shipping below ${inr(shipping.freeAbove)} · Free shipping at ${inr(shipping.freeAbove)} and above`);

// Phones: once an item is in the bag, the product button goes straight to checkout
export const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
// Images uploaded from Admin live on the API host (/uploads/…); bundled assets (/Products/…) are served by the site itself.
export const imgSrc = (url) => {
  if (!url) return "/Products/Home Page Incense.webp";
  if (/^https?:\/\//.test(url)) return url;
  return url.startsWith("/uploads") || url.startsWith("uploads") ? `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}` : url;
};

/** Sibling .webp for static /Products (and similar) assets only — not /uploads. */
export const imgWebpSrc = (url) => {
  const src = imgSrc(url);
  if (!src || /^https?:\/\//.test(src) || src.startsWith("data:")) return "";
  if (src.includes("/uploads")) return "";
  if (/\.svg($|\?)/i.test(src) || /\.webp($|\?)/i.test(src)) return "";
  if (!/^\/(Products|Daily%20Practices|Explore%20Sacred%20Wisdom|Timeless%20Wisdom)\//i.test(src)
    && !/^\/[A-Za-z0-9 _%-]+\.(jpe?g|png|gif)($|\?)/i.test(src)) {
    // allow root public files like /incense.webp and /Products/...
    if (!src.startsWith("/Products/") && !/^\/[^/]+\.(jpe?g|png|gif)($|\?)/i.test(src)) return "";
  }
  return src.replace(/\.(jpe?g|png|gif)($|\?)/i, ".webp$2");
};

export const SAMBRANI_SLUG = "sacred-sambrani-offering-cups";
export const CAMPHOR_SLUG = "camphor-ritual-duo";

/** Soft-split legacy `sambrani-camphor` into two shop tabs (PDF §12). */
export const shopTabs = (catalog) => {
  const cats = [];
  for (const c of catalog?.categories || []) {
    if (c.id === "sambrani-camphor") {
      cats.push({ id: "sambrani", label: "Sambrani" });
      cats.push({ id: "camphor", label: "Camphor" });
    } else {
      cats.push({ id: c.id, label: c.label });
    }
  }
  return [
    { id: "all", label: "All Products" },
    ...cats,
    { id: "curated-collections", label: "Curated Collections" },
  ];
};

/** Match a product to a shop category tab (incl. Sambrani / Camphor soft-split + legacy URL). */
export const productMatchesCategoryTab = (p, tab) => {
  if (!p || !tab || tab === "all") return true;
  if (tab === "sambrani") return p.slug === SAMBRANI_SLUG || p.category === "sambrani";
  if (tab === "camphor") return p.slug === CAMPHOR_SLUG || p.category === "camphor";
  if (tab === "sambrani-camphor") {
    return p.category === "sambrani-camphor" || p.slug === SAMBRANI_SLUG || p.slug === CAMPHOR_SLUG;
  }
  return p.category === tab;
};

/** Sacred Smoke Pair shows on Sambrani / Camphor tabs. */
export const isSmokePairTab = (tab) =>
  tab === "sambrani" || tab === "camphor" || tab === "sambrani-camphor";

export const getProduct = (catalog, slug) => catalog?.products.find((p) => p.slug === slug);
export const getBundle = (catalog, slug) => catalog?.bundles.find((b) => b.slug === slug);

export const variantInStock = (catalog, slug, key) => !!catalog?.availability.products[slug]?.[key];
export const productInStock = (catalog, p) => p.variants.some((v) => variantInStock(catalog, p.slug, v.key));
export const bundleInStock = (catalog, slug) => !!catalog?.availability.bundles[slug]?.available;

// Offered fragrance (stock-independent — OOS items still match a filter, with a badge)
export const productHasFragrance = (catalog, p, f) =>
  p.variants.some((v) => v.fragrances.includes(f) || v.key === f);

export const bundleHasFragrance = (catalog, b, f) => {
  if (b.needs.fragrance) {
    return b.components.some((c) => c.via === "fragrance" && productHasFragrance(catalog, getProduct(catalog, c.product) || { variants: [] }, f));
  }
  if (b.needs.camphor) {
    return b.components.some((c) => c.via === "camphor" && productHasFragrance(catalog, getProduct(catalog, c.product) || { variants: [] }, f));
  }
  if (b.needs.pair) {
    return b.components.some((c) => c.via === "pair" && (getProduct(catalog, c.product)?.variants || []).some((v) => v.key.split("-").includes(f)));
  }
  return b.components.some((c) => {
    if (c.via === "fixed" && (c.variant === f || c.variant === "all" || (c.variant || "").split("-").includes(f))) {
      const p = getProduct(catalog, c.product);
      if (p?.mode === "fixed") return c.variant === f; // Sambrani: Guggal only
      return true;
    }
    return false;
  });
};

export const braceletsSamePrice = (catalog) => {
  const beads = (catalog?.products || []).filter((p) => p.mode === "none");
  return beads.length > 0 && beads.every((p) => p.price === beads[0].price);
};

export const FORMAT_FILTERS = [
  { id: "sticks", label: "Sticks", category: "incense-sticks" },
  { id: "bamboo-less", label: "Bamboo-less", category: "bamboo-less-incense" },
  { id: "cones", label: "Cones", category: "incense-cones" },
  { id: "cups", label: "Cups", slugs: [SAMBRANI_SLUG] },
  { id: "tablets", label: "Tablets", slugs: [CAMPHOR_SLUG] },
  { id: "bracelets", label: "Bracelets", category: "sacred-beads" },
  { id: "collections", label: "Collections", bundles: true },
];

export const PRICE_FILTERS = [
  { id: "under-501", label: "Under ₹501", test: (n) => n < 501 },
  { id: "501-1000", label: "₹501–₹1,000", test: (n) => n >= 501 && n <= 1000 },
  { id: "1001-2000", label: "₹1,001–₹2,000", test: (n) => n >= 1001 && n <= 2000 },
  { id: "2000-plus", label: "₹2,000+", test: (n) => n > 2000 },
];

export const INTENTION_FILTERS = [
  { id: "courage", label: "Courage", slugs: ["tiger-eye-bracelet"] },
  { id: "protection", label: "Protection symbolism", slugs: ["evil-eye-bracelet"] },
  { id: "prosperity", label: "Prosperity", slugs: ["dhan-yog-bracelet"] },
  { id: "calm", label: "Calm", slugs: ["freshwater-pearl-bracelet"] },
  { id: "love", label: "Love & compassion", slugs: ["rose-quartz-rhodonite-bracelet"] },
  { id: "compassion", label: "Compassion", slugs: ["rose-quartz-rhodonite-bracelet"] },
];

/** PDF §12 Collection filter — Discovery / everyday / multi-format / home / bracelet. */
export const COLLECTION_FILTERS = [
  {
    id: "discovery",
    label: "Discovery",
    match: (b) =>
      /discovery/i.test(b?.slug || "") ||
      ["the-classic-pair", "the-fragrance-and-flame-pair", "the-pure-ritual-fragrance-pair"].includes(b?.slug),
  },
  {
    id: "everyday-ritual",
    label: "Everyday ritual",
    match: (b) =>
      /everyday/i.test(b?.slug || "") ||
      ["the-pure-ritual-pair", "the-personal-ritual-pair", "the-sacred-living-pair", "the-intention-and-flame-set"].includes(b?.slug),
  },
  {
    id: "multi-format",
    label: "Multi-format",
    match: (b) =>
      /multi-format/i.test(b?.group || "") ||
      /three-format|extended-three/i.test(b?.slug || "") ||
      ["the-complete-fragrance-ritual", "the-pure-ritual-27-and-ember-pair", "the-complete-ember-collection"].includes(b?.slug),
  },
  {
    id: "home-ritual",
    label: "Home ritual",
    match: (b) =>
      b?.homeModule === "complete" ||
      /home-ritual|sacred-home|sacred-smoke|sacred-offering|auspicious|complete-ritual|complete-fragrance|complete-home|sacred-space|abundance|protection-and-peace/i.test(b?.slug || ""),
  },
  {
    id: "bracelet-collections",
    label: "Bracelet collections",
    match: (b) => b?.group === "Bracelet collection",
  },
];

export const ALL_FRAGRANCE_IDS = ["guggal", "oud", "sandalwood"];

/**
 * PDF §12 fragrance filter options by context:
 * Sambrani / cups → Guggal only; Camphor / tablets → Guggal + Sandalwood (never Oud).
 */
export const fragranceFilterIds = ({ category, format } = {}) => {
  if (format === "cups" || category === "sambrani") return ["guggal"];
  if (format === "tablets" || category === "camphor") return ["guggal", "sandalwood"];
  if (category === "sambrani-camphor") return ["guggal", "sandalwood"];
  return ALL_FRAGRANCE_IDS;
};

export const matchesCollection = (b, collectionId) => {
  const r = COLLECTION_FILTERS.find((x) => x.id === collectionId);
  if (!r) return true;
  return !!b && r.match(b);
};

export const matchesFormat = (p, b, format) => {
  const f = FORMAT_FILTERS.find((x) => x.id === format);
  if (!f) return true;
  if (f.bundles) return !!b;
  if (p) return f.category ? p.category === f.category : (f.slugs || []).includes(p.slug);
  return false;
};

export const matchesPrice = (price, rangeId) => {
  const r = PRICE_FILTERS.find((x) => x.id === rangeId);
  return !r || r.test(Number(price) || 0);
};

export const matchesIntention = (p, intention) => {
  const r = INTENTION_FILTERS.find((x) => x.id === intention);
  if (!r) return true;
  return p ? r.slugs.includes(p.slug) : false;
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Build a cart line request (no authoritative prices — the server prices it)
export const productLine = (p, variantKey, quantity = 1) => {
  const v = p.variants.find((x) => x.key === variantKey) || p.variants[0];
  return {
    productId: `product:${p.slug}:${v.key}`,
    kind: "product", slug: p.slug, variant: v.key, quantity,
    title: p.name, variantLabel: p.mode === "none" ? "" : v.label,
    priceNum: p.price, image: p.image,
  };
};

/** Exact collection total: selected bracelets + fixed components. Unchosen bracelet slots use the cheapest bracelet (listing “from”). */
export function liveBundlePrice(catalog, b, selection, asMrp = false) {
  if (!catalog || !b) return (asMrp ? b?.mrp : 0) || b?.price || 0;
  const unit = (p) => (asMrp && p.mrp > p.price ? p.mrp : p.price);
  const beads = catalog.products.filter((p) => p.mode === "none");
  const cheapest = beads.length ? beads.reduce((m, p) => (p.price < m.price ? p : m)) : null;
  let total = 0;
  let bi = 0;
  const chosen = selection?.bracelets || [];
  for (const c of b.components) {
    if (c.bracelet) {
      const p = getProduct(catalog, chosen[bi++]) || cheapest;
      total += p ? unit(p) : 0;
    } else {
      const p = getProduct(catalog, c.product);
      total += p ? unit(p) : 0;
    }
  }
  return total;
}

export const bundleLine = (b, selection, quantity = 1, unitPrice) => ({
  productId: `bundle:${b.slug}:${selection.fragrance || ""}|${selection.camphor || ""}|${selection.pair || ""}|${[...(selection.bracelets || [])].sort().join("+")}`,
  kind: "bundle", slug: b.slug, selection, quantity,
  title: b.name, priceNum: unitPrice ?? b.price, image: b.image || "/Products/Home Page Incense.webp",
  variantLabel: [selection.fragrance && cap(selection.fragrance), selection.pair && selection.pair.split("-").map(cap).join(" + "), selection.camphor && `Camphor: ${cap(selection.camphor)}`].filter(Boolean).join(" · "),
});

export const fragLabel = (catalog, id) => catalog?.fragrances[id]?.label || cap(id);

/** Split query into words; every word must appear somewhere in `haystack` (AND). */
export const matchesSearchWords = (haystack, query) => {
  const text = String(haystack || "").toLowerCase();
  const words = String(query || "")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return true;
  return words.every((w) => text.includes(w));
};

export const productSearchText = (catalog, p) => {
  const catLabel = catalog?.categories?.find((c) => c.id === p.category)?.label || p.category || "";
  const frags = (p.variants || [])
    .flatMap((v) => v.fragrances || [])
    .map((f) => fragLabel(catalog, f))
    .join(" ");
  return [p.name, p.tagline, p.description, p.pack, p.slug, catLabel, frags].filter(Boolean).join(" ");
};

export const bundleSearchText = (catalog, b) => {
  const frags = Object.values(catalog?.fragrances || {})
    .map((f) => f.label)
    .join(" ");
  return [b.name, b.tagline, b.description, b.slug, frags].filter(Boolean).join(" ");
};

// Section 8.3 basket-building: one relevant add-on for what is already in the cart.
// Returns { slug, variant|null, reason } — variant is set only when it can be inferred safely
// (same fragrance); otherwise the shopper is sent to the product page to choose.
export function suggestAddOn(catalog, lines) {
  if (!catalog || !lines.length) return null;
  const has = (slug) => lines.some((l) => l.kind === "product" && l.slug === slug);
  const varOf = (slug) => lines.find((l) => l.kind === "product" && l.slug === slug)?.variant;
  const core = (v) => ["guggal", "oud", "sandalwood"].includes(v);
  const live = (slug) => {
    const p = getProduct(catalog, slug);
    return !!(p && p.status !== "archived" && productInStock(catalog, p));
  };
  const pick = (slug, variant, reason) => {
    if (has(slug) || !live(slug)) return null;
    if (variant && !variantInStock(catalog, slug, variant)) return null;
    return { slug, variant, reason };
  };

  if (has("sacred-notes-discovery") && core(varOf("sacred-notes-discovery"))) {
    const v = varOf("sacred-notes-discovery");
    return pick("pure-ritual-single", v, "Pair it with a bamboo-less format in the same fragrance.") ||
      pick("sacred-ember", v, "Add cones in the same fragrance.");
  }
  if (has("pure-ritual-single") && core(varOf("pure-ritual-single")))
    return pick("sacred-notes-discovery", varOf("pure-ritual-single"), "Add Sacred Notes sticks in the same fragrance.");
  if (has("sacred-ember") && core(varOf("sacred-ember")))
    return pick("sacred-notes-discovery", varOf("sacred-ember"), "Add Sacred Notes sticks in the same fragrance.");
  if (has("sacred-sambrani-offering-cups"))
    return pick("camphor-ritual-duo", null, "A natural complement to Sambrani — choose your camphor fragrance.");
  if (has("camphor-ritual-duo"))
    return pick("sacred-sambrani-offering-cups", "guggal", "A traditional Guggal offering to go with your camphor.");

  // Bracelet carts use suggestBraceletAddOns() in CartPage (§8.3 rows).
  const braceletLines = cartBraceletLines(catalog, lines);
  if (braceletLines.length >= 1) {
    const rows = suggestBraceletAddOns(catalog, lines);
    return rows[0] || null;
  }
  return null;
}

function cartBraceletLines(catalog, lines) {
  return (lines || []).filter(
    (l) =>
      l.kind === "product" &&
      (String(l.slug || "").endsWith("-bracelet") || getProduct(catalog, l.slug)?.category === "sacred-beads")
  );
}

/**
 * §8.3 bracelet basket rows when cart has one (or more) bracelets:
 * - 1 bracelet → one trade-up bracelet + cross-category + ritual complements
 * - 2+ bracelets → cross-category / ritual only (trade-up already done)
 */
export function suggestBraceletAddOns(catalog, lines) {
  if (!catalog || !lines?.length) return [];
  const has = (slug) => lines.some((l) => l.kind === "product" && l.slug === slug);
  const live = (slug) => {
    const p = getProduct(catalog, slug);
    return !!(p && p.status !== "archived" && productInStock(catalog, p));
  };
  const pick = (slug, variant, reason) => {
    if (has(slug) || !live(slug)) return null;
    if (variant && !variantInStock(catalog, slug, variant)) return null;
    return { slug, variant, reason };
  };

  const braceletLines = cartBraceletLines(catalog, lines);
  if (!braceletLines.length) return [];

  const out = [];
  if (braceletLines.length === 1) {
    const inCart = new Set(braceletLines.map((l) => l.slug));
    const second = (catalog.products || []).find(
      (p) =>
        p.category === "sacred-beads" &&
        p.status !== "archived" &&
        !inCart.has(p.slug) &&
        productInStock(catalog, p)
    );
    if (second) {
      const v = second.variants?.find((x) => x.active !== false)?.key || second.variants?.[0]?.key || "default";
      if (variantInStock(catalog, second.slug, v)) {
        out.push({
          slug: second.slug,
          variant: v,
          reason: "Bracelet trade-up — add a second different intention.",
        });
      }
    }
  }

  // Cross-category purchase (§8.3)
  const cross = [
    pick("sacred-notes-discovery", null, "Cross-category purchase — pair with Sacred Notes Discovery."),
    pick("pure-ritual-single", null, "Cross-category purchase — pair with Pure Ritual Single."),
    pick("sacred-ember", null, "Cross-category purchase — pair with Sacred Ember cones."),
  ].filter(Boolean);
  out.push(...cross);

  // Ritual complements (§8.3)
  const ritual = [
    pick("sacred-sambrani-offering-cups", "guggal", "Ritual complement — add Sambrani Cups."),
    pick("camphor-ritual-duo", null, "Ritual complement — add Camphor Ritual Duo."),
  ].filter(Boolean);
  out.push(...ritual);

  // §8.3: never dump the whole table — one (or at most two) relevant add-ons
  return out.slice(0, 2);
}

// Contents summary lines for a bundle, e.g. "1 × Sacred Notes Discovery"
export function bundleContentLines(catalog, b) {
  return b.components.map((c) => {
    if (c.bracelet) return "1 × Bracelet of your choice";
    const p = getProduct(catalog, c.product);
    const frag = c.via === "fixed" && catalog.fragrances[c.variant]; // bracelets / Triveni have no single fragrance to show
    const how = frag ? ` (${frag.label})` : "";
    return `1 × ${p?.name || c.product}${how}`;
  });
}

/**
 * Short factual tagline: the admin tagline if set, otherwise built from the real products inside
 * ("Sacred Notes Discovery, Pure Ritual Single & Sacred Ember — one fragrance across every format").
 */
export function bundleShortDescription(b, catalog) {
  if (b?.tagline) return b.tagline;
  const names = (b?.components || []).filter((c) => c.product).map((c) => getProduct(catalog, c.product)?.name).filter(Boolean);
  const braceletSlots = (b?.components || []).filter((c) => c.bracelet).length;
  const parts = [...names];
  if (braceletSlots) parts.push(braceletSlots === 1 ? "a bracelet of your choice" : `${braceletSlots} bracelets of your choice`);
  if (!parts.length) return String(b?.description || "").split(/(?<=\.)\s/)[0].replace(/\.$/, "");
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} & ${parts[parts.length - 1]}` : parts[0];
  const n = b.needs || {};
  const note = n.pair ? "your chosen fragrance pair" : n.fragrance ? "one fragrance across every format" : n.camphor ? "with your camphor fragrance" : "";
  return note ? `${list} — ${note}` : list;
}

/**
 * The products inside a collection, one row per component: { qty, name, meta, image, slot }.
 * `selection` (fragrance / camphor / pair / bracelets) fills in the customer's choices; `slot` marks a
 * bracelet the customer still has to pick (no product image yet).
 */
export function bundleItems(catalog, b, selection = {}) {
  const { fragrance, camphor, pair, bracelets = [] } = selection;
  let bi = 0;
  return (b?.components || []).map((c) => {
    if (c.bracelet) {
      const sl = bracelets[bi++];
      const p = sl && getProduct(catalog, sl);
      return p
        ? { qty: 1, name: p.name, meta: formatPackFacts(p.pack), image: p.image, slot: false }
        : { qty: 1, name: "Bracelet — your choice", meta: "Select your bracelet", image: "", slot: true };
    }
    const p = getProduct(catalog, c.product);
    const f = c.via === "pair" ? pair : c.via === "fixed" ? c.variant : c.via === "camphor" ? camphor : fragrance;
    let fragranceLabel = "";
    if (f && p) {
      if (c.via === "pair") fragranceLabel = f.split("-").map((x) => catalog.fragrances[x]?.label || x).join(" + ");
      else if (!(c.via === "fixed" && p.mode === "none")) fragranceLabel = catalog.fragrances[f]?.label || "";
    }
    return {
      qty: 1,
      name: p?.name || c.product,
      meta: includeMetaLine({ pack: p?.pack, via: c.via, fragranceLabel }),
      image: p?.image || "",
      slot: false,
    };
  });
}

/** Soften catalog pack facts for UI — middots, drop redundant notes. */
export function formatPackFacts(pack) {
  if (!pack) return "";
  let s = String(pack).trim();
  s = s.replace(/\s*;?\s*one fragrance per pack\.?/gi, "");
  s = s.replace(/\s*;?\s*one selected pair\.?/gi, "");
  s = s.replace(/\bnet weight\b/gi, "");
  s = s.replace(/\s{2,}/g, " ").replace(/\s*;\s*/g, " · ").replace(/\.\s*$/, "").trim();
  s = s.replace(/^(\d+)\s+units$/i, "Pack of $1");
  s = s.replace(/^(\d+)\s+cones$/i, "Pack of $1 cones");
  s = s.replace(/\s*·\s*$/, "").replace(/^\s*·\s*/, "").replace(/\s·\s·/g, " · ").trim();
  return s;
}

/** One polished meta line under a collection “What's included” row. */
export function includeMetaLine({ pack, via, fragranceLabel }) {
  let status = "";
  if (fragranceLabel) status = fragranceLabel;
  else if (via === "camphor") status = "Select camphor fragrance";
  else if (via === "pair") status = "Select fragrance pair";
  else if (via === "fragrance") status = "Select your fragrance";

  const facts = formatPackFacts(pack);
  return [status, facts].filter(Boolean).join(" · ");
}

/**
 * Collection-level thumb for curated bundles (not a single product packshot).
 * Prefers admin-uploaded `b.image`; otherwise format / home lifestyle art.
 */
export function bundleThumbImage(_catalog, b) {
  if (!b) return "/Products/Home Page Incense.webp";
  if (b.image) return b.image;

  const comps = b.components || [];
  let hasBracelet = comps.some((c) => c.bracelet || /bracelet/i.test(c.product || ""));
  let hasSticks = false;
  let hasBamboo = false;
  let hasCones = false;
  let hasSmoke = false;

  for (const c of comps) {
    if (c.bracelet) continue;
    const p = getProduct(_catalog, c.product);
    const cat = p?.category || "";
    if (cat === "incense-sticks") hasSticks = true;
    else if (cat === "bamboo-less-incense") hasBamboo = true;
    else if (cat === "incense-cones") hasCones = true;
    else if (cat === "sambrani-camphor" || cat === "sambrani" || cat === "camphor") hasSmoke = true;
    else if (cat === "sacred-beads") hasBracelet = true;
  }

  const group = String(b.group || "").toLowerCase();

  // Multi-category / bracelet + ritual → devotion-box lifestyle (reads as a set)
  if (hasBracelet && (hasSticks || hasBamboo || hasCones || hasSmoke || group.includes("+"))) {
    return "/Products/Home Page Devotion Box.webp";
  }
  if (group.includes("bracelet collection") || (hasBracelet && !hasSticks && !hasBamboo && !hasCones && !hasSmoke)) {
    return "/Products/Home Page mala.webp";
  }
  if (hasSmoke && !hasSticks && !hasBamboo && !hasCones) {
    return "/Products/Home Page Sambrani.webp";
  }
  if (hasCones && !hasSticks && !hasBamboo) {
    return "/Products/Format Incense Cones.webp";
  }
  if (hasBamboo && !hasSticks) {
    return "/Products/Format Bamboo-less Incense.webp";
  }
  if (hasSticks && hasBamboo) {
    // Classic Pair etc. — format art, not Discovery/Pure Ritual packshots
    return "/Products/Format Incense Sticks.webp";
  }
  if (hasSticks || group.includes("incense") || group.includes("ritual")) {
    return "/Products/Home Page Incense.webp";
  }
  return "/Products/Home Page Devotion Box.webp";
}


// ── Quantity limits (real stock, capped at MAX_LINE_QTY) ──
export const productMaxQty = (catalog, slug, variantKey) =>
  catalog?.availability?.limits?.products?.[slug]?.[variantKey] ?? 0;

// Before a fragrance/pair is chosen: the most that could still be added for ANY option (real stock minus what is already in the cart)
export const productMaxQtyAny = (catalog, product, cartItems = []) =>
  Math.max(
    0,
    ...product.variants
      .filter((v) => v.active !== false)
      .map((v) => {
        const have = cartItems.find((i) => i.productId === `product:${product.slug}:${v.key}`)?.quantity || 0;
        return Math.max(0, productMaxQty(catalog, product.slug, v.key) - have);
      }),
  );

// Bundle max = lowest limit among the selected options and fixed components
export const bundleMaxQty = (catalog, slug, sel) => {
  const l = catalog?.availability.limits?.bundles[slug];
  if (!l) return 0;
  const vals = [l.fixed];
  if (sel.fragrance) vals.push(l.fragrance[sel.fragrance] ?? 0);
  if (sel.camphor) vals.push(l.camphor[sel.camphor] ?? 0);
  if (sel.pair) vals.push(l.pair?.[sel.pair] ?? 0);
  (sel.bracelets || []).forEach((b) => vals.push(l.bracelets[b] ?? 0));
  return Math.min(MAX_LINE_QTY, ...vals);
};
