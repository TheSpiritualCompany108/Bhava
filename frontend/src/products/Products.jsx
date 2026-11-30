import React, { useState, useMemo, useEffect, useSyncExternalStore } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import styles from "./Products.module.css";
import shop from "../shop/Shop.module.css";
import { useCart } from "../context/CartContext";
import useCatalog from "../hooks/useCatalog";
import { useHomepageSectionState, resolveHomepageImageUrl } from "../hooks/useHomepageSection";
import { ProductCard, BundleCard } from "../shop/Cards";
import SortDropdown from "./SortDropdown";
import FilterDrawer, { FilterIconButton } from "../shop/FilterDrawer";
import {
  shopTabs,
  productHasFragrance,
  bundleHasFragrance,
  productInStock,
  bundleInStock,
  FORMAT_FILTERS,
  PRICE_FILTERS,
  INTENTION_FILTERS,
  COLLECTION_FILTERS,
  fragranceFilterIds,
  productMatchesCategoryTab,
  isSmokePairTab,
  matchesFormat,
  matchesPrice,
  matchesIntention,
  matchesCollection,
  matchesSearchWords,
  productSearchText,
  bundleSearchText,
} from "../shop/shopUtils";
import Seo, { siteOrigin, clipDesc } from "../components/Seo";

const DEFAULT_FILTERS = {
  category: true, collection: true, fragrance: true, format: true, price: true, intention: true, availability: true,
};

const MOBILE_QUERY = "(max-width: 768px)";
const subscribeMobile = (cb) => {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const getIsMobile = () => window.matchMedia(MOBILE_QUERY).matches;

export default function Products() {
  const { itemCount } = useCart();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { catalog, loading, error, reload } = useCatalog();

  const tabs = shopTabs(catalog);
  const rawCategory = params.get("category") || "";
  const tab = tabs.some((t) => t.id === rawCategory) || rawCategory === "sambrani-camphor"
    ? (rawCategory || "all")
    : "all";
  // Each category URL in the sitemap gets its own title/description/canonical instead of sharing the shop's.
  const tabLabel = tab !== "all" ? tabs.find((t) => t.id === tab)?.label || "" : "";
  const [expandedTab, setExpandedTab] = useState(null);
  const showMore = expandedTab === tab;
  const format = FORMAT_FILTERS.some((f) => f.id === params.get("format")) ? params.get("format") : "";
  const allowedFragrances = fragranceFilterIds({ category: tab, format });
  const fragrance = allowedFragrances.includes(params.get("fragrance")) ? params.get("fragrance") : "";
  const priceRange = PRICE_FILTERS.some((f) => f.id === params.get("price")) ? params.get("price") : "";
  const intention = INTENTION_FILTERS.some((f) => f.id === params.get("intention")) ? params.get("intention") : "";
  const collection = COLLECTION_FILTERS.some((f) => f.id === params.get("collection")) ? params.get("collection") : "";
  const availability = params.get("availability") === "in-stock" ? "in-stock" : "";
  const [searchQuery, setSearchQuery] = useState(() => params.get("q") || "");
  const [sortBy, setSortBy] = useState("featured");
  const [toast, setToast] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Keep local search in sync when navbar (or a shared link) sets ?q=
  useEffect(() => {
    setSearchQuery(params.get("q") || "");
  }, [params]);

  // Push typed search into the URL so navbar + page stay in sync
  useEffect(() => {
    const current = params.get("q") || "";
    const next = searchQuery.trim();
    if (current === next) return undefined;
    const t = setTimeout(() => {
      const sp = new URLSearchParams(params);
      if (next) sp.set("q", next);
      else sp.delete("q");
      setParams(sp, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery, params, setParams]);

  const [bannerData, bannerLoaded] = useHomepageSectionState("productsBanner");
  const bannerSlides = useMemo(() => {
    const fromSlides = Array.isArray(bannerData?.slides)
      ? bannerData.slides
          .map((s) => {
            const img = s?.image || bannerData?.items?.[s?.id]?.image || "";
            return img ? { id: s.id || img, image: img, mobileImage: s.mobileImage || "" } : null;
          })
          .filter(Boolean)
      : [];
    if (fromSlides.length) return fromSlides;
    const legacy = bannerData?.bannerImage || bannerData?.image || bannerData?.items?.banner?.image;
    if (legacy) return [{ id: "banner", image: legacy }];
    return [{ id: "default", image: "/Slide 02.webp" }];
  }, [bannerData]);
  const [bannerIndex, setBannerIndex] = useState(0);
  // Phones (≤768px) get the slide's separate mobile banner when the admin uploaded one.
  const isMobile = useSyncExternalStore(subscribeMobile, getIsMobile, () => false);
  const bannerSrcs = useMemo(
    () =>
      bannerSlides.map((s) => {
        if (isMobile && s.mobileImage) return resolveHomepageImageUrl(s.mobileImage);
        const raw = s.image || "/Slide 02.webp";
        if (!raw || raw === "/Slide 02.webp" || raw.startsWith("/Slide") || raw.startsWith("/Products")) return raw;
        return resolveHomepageImageUrl(raw);
      }),
    [bannerSlides, isMobile],
  );
  // The phone artwork is 375 x 400, so the banner gets taller while such a slide is showing
  const bannerPortrait = isMobile && !!bannerSlides[bannerIndex]?.mobileImage;
  const kicker = bannerData?.kicker || "The Spiritual Company";
  const title = bannerData?.title || "Bhava: Rituals";
  const subtitle =
    bannerData?.subtitle ||
    "Incense Sticks, Bamboo-less Incense, Sambrani, Camphor and Sacred Beads — chosen with care for a more considered daily ritual.";

  const shopFilters = { ...DEFAULT_FILTERS, ...(catalog?.shopFilters || {}) };

  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v && v !== "all") next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const clearFilters = () => {
    setSearchQuery("");
    setExpandedTab(null);
    setParams({}, { replace: true });
  };

  const activeFilterCount = [
    tab !== "all" && shopFilters.category,
    collection && shopFilters.collection,
    fragrance && shopFilters.fragrance,
    format && shopFilters.format,
    priceRange && shopFilters.price,
    intention && shopFilters.intention,
    availability && shopFilters.availability,
  ].filter(Boolean).length;

  // Drop fragrance from the URL when context rules no longer allow it (e.g. Oud on Camphor)
  useEffect(() => {
    const raw = params.get("fragrance");
    if (!raw) return;
    if (fragranceFilterIds({ category: tab, format }).includes(raw)) return;
    const next = new URLSearchParams(params);
    next.delete("fragrance");
    setParams(next, { replace: true });
  }, [tab, format, params, setParams]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    setBannerIndex(0);
  }, [bannerSlides.length]);

  // Preload so crossfade never shows a blank frame
  useEffect(() => {
    bannerSrcs.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [bannerSrcs]);

  useEffect(() => {
    if (bannerSlides.length < 2) return undefined;
    const t = setInterval(() => {
      setBannerIndex((i) => (i + 1) % bannerSlides.length);
    }, 5000);
    return () => clearInterval(t);
  }, [bannerSlides.length]);

  useEffect(() => {
    document.body.style.overflow = filtersOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [filtersOpen]);

  const q = searchQuery.trim().toLowerCase();
  const q0 = q;

  const items = useMemo(() => {
    if (!catalog) return { products: [], bundles: [], hasMoreCollections: false };
    let products = catalog.products
      .filter((p) => p.price > 0 && p.status !== "archived")
      .map((p, i) => ({ p, i }));
    let bundles = catalog.bundles
      .filter((b) => b.price > 0)
      .map((b, i) => ({ b, i }));

    if (tab === "curated-collections" || collection) products = [];
    else if (tab !== "all") products = products.filter(({ p }) => productMatchesCategoryTab(p, tab));
    // PDF §9.2: Sambrani / Camphor pages also surface Sacred Smoke Pair
    if (isSmokePairTab(tab)) bundles = bundles.filter(({ b }) => b.slug === "the-sacred-smoke-pair");
    else if (tab !== "all" && tab !== "curated-collections" && !collection) bundles = [];

    if (collection) {
      bundles = bundles.filter(({ b }) => matchesCollection(b, collection));
    }
    if (fragrance) {
      products = products.filter(({ p }) => productHasFragrance(catalog, p, fragrance));
      bundles = bundles.filter(({ b }) => bundleHasFragrance(catalog, b, fragrance));
    }
    if (format) {
      products = products.filter(({ p }) => matchesFormat(p, null, format));
      bundles = bundles.filter(({ b }) => matchesFormat(null, b, format));
    }
    if (priceRange) {
      products = products.filter(({ p }) => matchesPrice(p.price, priceRange));
      bundles = bundles.filter(({ b }) => matchesPrice(b.price, priceRange));
    }
    if (intention) {
      products = products.filter(({ p }) => matchesIntention(p, intention));
      bundles = [];
    }
    if (availability === "in-stock") {
      products = products.filter(({ p }) => productInStock(catalog, p));
      bundles = bundles.filter(({ b }) => bundleInStock(catalog, b.slug));
    }
    if (q) {
      products = products.filter(({ p }) => matchesSearchWords(productSearchText(catalog, p), q));
      bundles = bundles.filter(({ b }) => matchesSearchWords(bundleSearchText(catalog, b), q));
    }

    const canLimitToFeatured = (tab === "curated-collections" || tab === "all") && !q0 && !collection;
    const hasFeaturedBundles = bundles.some(({ b }) => b.featured);
    const hasMoreCollections =
      canLimitToFeatured && hasFeaturedBundles && bundles.some(({ b }) => !b.featured);
    if (canLimitToFeatured && !showMore && hasFeaturedBundles) {
      bundles = bundles.filter(({ b }) => b.featured);
    }

    const cmp = {
      "price-low": (a, b) => a.price - b.price,
      "price-high": (a, b) => b.price - a.price,
      name: (a, b) => a.name.localeCompare(b.name),
    }[sortBy];
    const sortedP = products.map((x) => x.p);
    const sortedB = bundles.map((x) => x.b);
    if (cmp) {
      sortedP.sort(cmp);
      sortedB.sort(cmp);
    } else if (tab === "curated-collections" || collection) {
      // PDF §9.2: Three-Format Discovery → Complete Fragrance Ritual → Complete Home Ritual Set → bracelet-led sets → rest
      const lead = ["the-three-format-discovery", "the-complete-fragrance-ritual", "the-complete-home-ritual-set"];
      const rank = (b) => (lead.includes(b.slug) ? lead.indexOf(b.slug) : b.components.some((c) => c.bracelet) ? 10 : 20);
      sortedB.sort((a, b) => rank(a) - rank(b) || (a.priority || 99) - (b.priority || 99) || a.sortOrder - b.sortOrder);
    } else {
      sortedB.sort((a, b) => (a.featured === b.featured ? (a.featured ? a.priority - b.priority : a.sortOrder - b.sortOrder) : a.featured ? -1 : 1));
    }
    return { products: sortedP, bundles: sortedB, hasMoreCollections };
  }, [catalog, tab, collection, fragrance, format, priceRange, intention, availability, q, q0, sortBy, showMore]);

  const total = items.products.length + items.bundles.length;

  return (
    <div className={styles.page}>
      <Seo
        title={tabLabel ? `${tabLabel} | Shop Bhava: by The Spiritual Company` : "Shop incense, Sambrani, camphor and sacred beads | Bhava:"}
        description={clipDesc(tabLabel
          ? `Shop ${tabLabel.toLowerCase()} from Bhava: by The Spiritual Company — sacred ritual essentials crafted for daily practice.`
          : "Sacred Notes incense, Pure Ritual, Sacred Ember, Sambrani, camphor and five intention bracelets from Bhava: by The Spiritual Company.")}
        canonical={`${siteOrigin()}/products${tabLabel ? `?category=${tab}` : ""}`}
      />
      {toast && (
        <div className={styles.toast} role="status">
          <span>✓ Added “{toast}” to your cart</span>
          <button className={styles.toastLink} onClick={() => navigate("/cart")}>
            View Cart ({itemCount}) →
          </button>
        </div>
      )}

      <section className={styles.bannerSection}>
        <div className={`${styles.bannerContainer} ${bannerPortrait ? styles.bannerPortrait : ""}`} style={{ visibility: bannerLoaded ? "visible" : "hidden" }}>
          {bannerSrcs.map((src, i) => (
            <img
              key={bannerSlides[i]?.id || src}
              src={src}
              alt={i === bannerIndex ? "Bhava: — shop sacred beads, incense, Sambrani and camphor" : ""}
              className={`${styles.bannerImg} ${i === bannerIndex ? styles.bannerImgActive : ""}`}
              fetchPriority={i === 0 ? "high" : "low"}
              aria-hidden={i !== bannerIndex}
            />
          ))}
          {bannerSlides.length > 1 && (
            <div className={styles.bannerDots} role="tablist" aria-label="Banner slides">
              {bannerSlides.map((s, i) => (
                <button
                  key={s.id || i}
                  type="button"
                  role="tab"
                  aria-selected={i === bannerIndex}
                  aria-label={`Banner slide ${i + 1}`}
                  className={`${styles.bannerDot} ${i === bannerIndex ? styles.bannerDotOn : ""}`}
                  onClick={() => setBannerIndex(i)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className={styles.collectionHeaderSection}>
        <div className={styles.collectionHeaderContent}>
          <span className={styles.collectionKicker}>{kicker}</span>
          <h1 className={styles.collectionTitle}>{title}</h1>
          <p className={styles.collectionSub}>{subtitle}</p>

          <div className={styles.searchBarWrapper}>
            <span className={styles.searchIcon} aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
            </span>
            <input
              type="search"
              placeholder="Search incense, bracelets, Sambrani, camphor…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.searchInput}
              aria-label="Search products"
            />
            {searchQuery && (
              <button className={styles.searchClearBtn} onClick={() => setSearchQuery("")} aria-label="Clear search">✕</button>
            )}
          </div>
        </div>
      </section>

      <section className={styles.controlsBar}>
        <div className={styles.toolbarRow}>
          <FilterIconButton open={filtersOpen} onClick={() => setFiltersOpen(true)} activeCount={activeFilterCount} />
          {catalog && (
            <span className={styles.resultCount}>
              Showing <strong>{total}</strong> {total === 1 ? "item" : "items"}
              {q ? ` for “${searchQuery.trim()}”` : ""}
              {fragrance && catalog.fragrances[fragrance] ? ` in ${catalog.fragrances[fragrance].label}` : ""}
            </span>
          )}
          <div className={styles.sortContainer}>
            <span className={styles.sortLabel} id="sortLabel">Sort By</span>
            <SortDropdown value={sortBy} onChange={setSortBy} />
          </div>
        </div>
      </section>

      <FilterDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        catalog={catalog}
        shopFilters={shopFilters}
        tabs={tabs}
        values={{ tab, fragrance, format, priceRange, intention, availability, collection }}
        onSet={setParam}
        onClear={clearFilters}
        activeCount={activeFilterCount}
      />

      <main className={styles.container}>
        {loading && <div className={shop.loadingBox}>Loading the collection…</div>}

        {error && !loading && (
          <div className={shop.loadingBox}>
            <p>{error}</p>
            <button className={shop.btn} onClick={reload}>Try again</button>
          </div>
        )}

        {catalog && total === 0 && (
          <div className={shop.loadingBox}>
            <h3 style={{ fontFamily: "'Canela', serif", fontSize: 24, color: "#4A0B1D", marginBottom: 8 }}>Nothing matches yet</h3>
            <p>Try another word, category, or fragrance.</p>
            <button className={shop.btn} onClick={clearFilters}>Reset filters</button>
          </div>
        )}

        {catalog && items.products.length > 0 && (
          <div className={shop.grid}>
            {items.products.map((p) => (
              <ProductCard key={p.slug} product={p} catalog={catalog} onAdded={setToast} />
            ))}
          </div>
        )}

        {catalog && items.bundles.length > 0 && (
          <section aria-labelledby="collections-h" style={{ marginTop: items.products.length ? 56 : 0 }}>
            <div className={shop.head} style={{ marginBottom: 24 }}>
              <span className={shop.kicker}>Curated Collections</span>
              <h2 id="collections-h" className={shop.h2} style={{ fontSize: 30 }}>Complete the ritual</h2>
              <p className={shop.sub}>
                Each collection is priced at exactly the sum of its products — you always see exactly what is included.
              </p>
            </div>
            <div className={shop.grid3}>
              {items.bundles.map((b) => (
                <BundleCard key={b.slug} bundle={b} catalog={catalog} />
              ))}
            </div>
            {items.hasMoreCollections && (
              <div className={shop.center}>
                <button
                  type="button"
                  className={`${shop.btn} ${shop.btnGhost}`}
                  onClick={() => setExpandedTab((cur) => (cur === tab ? null : tab))}
                >
                  {showMore ? "Show featured collections only" : "Show more collections"}
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
