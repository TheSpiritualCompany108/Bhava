import { useMemo } from "react";
import useHomepageSection, { resolveHomepageImageUrl, PLACEHOLDER_IMAGE } from "../hooks/useHomepageSection";
import { categoryMapping } from "../utils/categoryMapping";

/**
 * Bhakti page (/knowledge) — admin-editable content.
 *
 * Everything the admin can edit lives in ONE document (key "bhaktiPage") that is saved
 * through the same /api/admin/homepage/:key endpoint the Homepage editor uses.
 * The values below are the site's built-in content: when the admin has saved nothing
 * (or leaves a field blank) the page shows exactly this, so it never renders empty.
 *
 * Shape of the saved override document:
 *   {
 *     hero: { line1, line2, buttonText, buttonLink },
 *     commitments: { headingAccent, headingPrimary, list: [{ id, title, highlights[], buttonText, route, color }] },
 *     exploreWisdom: { headingAccent, headingRest, buttonText, list: [{ id, title, description, route }] },
 *     tigerEye: { buttonText, list: [{ id, eyebrow, title, description, highlights[], color }] },
 *     structuredPractices: { title, tagline, buttonText, list: [{ id, title, hook, description, route }] },
 *     tigerEyeCollection: { eyebrow, headingPrefix, headingAccent, subtitle, list: [{ id, name, tagline, description, benefit, cta, route }] },
 *     reflection: { label },
 *     tileSections: { "<category>": { title, subtitle } },
 *     items: { "<section>__<id>": { image } }   // uploaded images (written by the server)
 *   }
 */
export const BHAKTI_KEY = "bhaktiPage";

export const BHAKTI_DEFAULTS = {
  hero: {
    line1: "The mind often feels scattered.",
    line2: "A simple ritual creates stillness.",
    buttonText: "Begin with Bhava:",
    buttonLink: "",
    image: "/Bhakti .webp",
  },

  commitments: {
    headingAccent: "A structured practice",
    headingPrimary: "makes it possible.",
    list: [
      {
        id: "108-day",
        title: "108-Day Mantra Sādhana",
        highlights: ["Discipline is built over time.", "A guided daily structure supports you.", "Commit to the practice with Bhava:"],
        buttonText: "Begin the 108-Day Practice",
        color: "#470017",
        image: "/Sacred%20Commitments%20for%20the%20Disciplined%20Soul/108-Day%20Mantra%20Sadhana.webp",
        route: "/knowledge/108-day-sadhana",
      },
      {
        id: "40-day",
        title: "40-Day Gita Wisdom Path",
        highlights: ["Understanding takes time.", "A structured path brings clarity.", "Study a little each day with Bhava:"],
        buttonText: "Begin the 40-Day Path",
        color: "#2B6291",
        image: "/Sacred%20Commitments%20for%20the%20Disciplined%20Soul/40%20Day%20Gita%20Wisdom%20Path.webp",
        route: "/knowledge/40-day-gita-wisdom",
      },
      {
        id: "21-day",
        title: "21-Day Dhyān Challenge",
        highlights: ["The mind rarely stays still.", "A guided practice creates steadiness.", "Sit with it daily."],
        buttonText: "Begin the 21-Day Practice with Bhava:",
        color: "#351751",
        image: "/Sacred%20Commitments%20for%20the%20Disciplined%20Soul/21%20Dhyan%20Challenge.webp",
        route: "/knowledge/21-day-dhyan",
      },
    ],
  },

  exploreWisdom: {
    headingAccent: "Explore",
    headingRest: "Sacred Wisdom",
    buttonText: "Explore More",
    list: [
      { id: 1, title: "Puja Rituals", description: "Learn the sacred art of worship, traditional puja vidhi, and daily ritual practices.", route: "/knowledge/puja-rituals", image: "/Explore Sacred Wisdom/Puja Rituals.webp" },
      { id: 2, title: "Vedic Scriptures", description: "Dive deep into the Vedas, Upanishads, and Puranas with expert commentary and translations.", route: "/knowledge/vedic-scriptures", image: "/Explore Sacred Wisdom/Vedic Scriptures.webp" },
      { id: 3, title: "Temple Traditions", description: "Learn the sacred rituals, architectural significance, and spiritual practices of ancient temples.", route: "/knowledge/temple-traditions", image: "/Explore Sacred Wisdom/Temple Traditions.webp" },
      { id: 4, title: "Mantras & Prayers", description: "Discover the power of sacred mantras with proper pronunciation, meanings, and benefits.", route: "/knowledge/mantras-prayers", image: "/Explore Sacred Wisdom/Mantras & Prayers.webp" },
      { id: 5, title: "Meditation Practices", description: "Master ancient meditation techniques from yoga traditions and spiritual lineages.", route: "/knowledge/meditation-practices", image: "/Explore Sacred Wisdom/Meditation Practices.webp" },
      { id: 6, title: "Festivals & Celebrations", description: "Understand the spiritual significance and traditional observances of Hindu festivals.", route: "/knowledge/festivals-celebrations", image: "/Explore Sacred Wisdom/Festivals & Celebrations.webp" },
    ],
  },

  tigerEye: {
    buttonText: "Explore →",
    list: [
      {
        id: 1,
        eyebrow: "SACRED STRATEGY",
        title: "Why 108 and Tiger Eye Are the Ultimate Spiritual Power Pair",
        highlights: [
          "Daily guided ritual with Tiger Eye mala",
          "Sacred mantra teachings & 108 philosophy",
          "Community of devoted seekers",
        ],
        image: "/Sacred Mission.webp",
        color: "#4A0B1D",
        description:
          "108 appears in the distance between the Earth and Sun, in the 108 Upanishads, 108 sacred sites, 108 beads of the mala — it is the universe's ordering frequency. Tiger Eye is the stone of the disciplined warrior.",
        expandedContent: {
          eyebrow: "SACRED STRATEGY",
          title: "Why 108 and Tiger Eye Are the Ultimate Spiritual Power Pair",
          fullDescription:
            "108 appears in the distance between the Earth and Sun (108 · the Sun's diameter), in the 108 Upanishads, 108 sacred sites, 108 beads of the mala — it is the universe's ordering frequency.",
          facts: [
            "108 Upanishads — The complete library of Vedantic wisdom",
            "108 × Sun Diameter — Earth–Sun distance, cosmic proof",
            "Tiger Eye Chakras — Solar plexus · Root, power & grounding",
            "108-Second Ritual — Nervous system reset protocol",
            "Godin's Tribe — 10,000 · devoted seekers, not mass marketing",
            "6 Pillars — Kotler · Godin · Ries · Trout strategic core",
          ],
        },
      },
      {
        id: 2,
        eyebrow: "CIVILIZATIONAL CODE",
        title: "The Civilizational Code: 108 & Tiger Eye",
        highlights: [
          "Sacred Geometry — 108 encoded in cosmic proportions",
          "Tiger Eye Power — Concentration, discipline & focused action",
          "Civilizational Renewal — Beyond wellness, toward cultural transformation",
        ],
        image: "/Temple Blessed.webp",
        color: "#4A0B1D",
        description:
          "108 is not just a number — it is the universe's blueprint encoded in sacred geometry, planetary cycles, and ancient yogic science.",
        expandedContent: {
          title: "The Civilizational Code: 108 & Tiger Eye",
          fullDescription:
            "108 is not just a number — it is the universe's blueprint encoded in sacred geometry, planetary cycles, and ancient yogic science.",
          facts: [
            "Sacred Geometry — 108 encoded in cosmic proportions and planetary cycles",
            "Vedic Science — The ancient wisdom of 108 Upanishads and sacred sites",
            "Tiger Eye Power — Concentration, discipline, and grounded focus",
            "Modern Dharma — Bringing ancient wisdom into contemporary life",
            "Civilizational Renewal — Beyond wellness, toward cultural transformation",
            "The 108 Tribe — A movement of 10,000+ devoted practitioners",
          ],
        },
      },
      {
        id: 3,
        eyebrow: "PERSONAL DHARMA",
        title: "108 + Tiger Eye: Your Personal Dharmic Operating System",
        highlights: [
          "Order (108) — Structure, completion & cosmic alignment",
          "Power (Tiger Eye) — Courage, protection & focused action",
          "Daily Integration — 108-second ritual for nervous system reset",
        ],
        image: "/108-Day Mantra Sadhana.webp",
        color: "#4A0B1D",
        description:
          "108 encodes cosmic order and completion, while Tiger Eye carries grounded courage and protection. Together they become a daily system that anchors modern life in Dharma.",
        expandedContent: {
          title: "108 + Tiger Eye: Your Personal Dharmic Operating System",
          fullDescription:
            "108 encodes cosmic order and completion, while Tiger Eye carries grounded courage and protection. Together they become a daily system that anchors modern life in Dharma.",
          facts: [
            "Order (108) — Structure, completion, and cosmic alignment",
            "Power (Tiger Eye) — Courage, protection, and focused action",
            "Daily Integration — 108-second ritual for nervous system reset",
            "Personal Dharma — Your unique path of spiritual discipline",
            "Modern Life Navigation — Through chaos, abundance, and ambition",
            "Sacred Anchor — A physical and spiritual talisman for your journey",
          ],
        },
      },
      {
        id: 4,
        eyebrow: "108 · TIGER EYE · MODERN DHARMA",
        title: "From Stones to Symbolic Infrastructure",
        highlights: [
          "Order (108): structure, completion & cosmic order",
          "Power (Tiger Eye): courage, protection & grounded focus",
          "Daily 108-Second Ritual: stillness, breath & anchor stone",
        ],
        image: "/Premium Quality.webp",
        color: "#4A0B1D",
        description:
          "In Hindu civilization, 108 appears again and again as a signal of wholeness — in malas, temple canons, sacred name-garlands, and cosmic mappings.",
        expandedContent: {
          eyebrow: "108 · TIGER EYE · MODERN DHARMA",
          title: "From Stones to Symbolic Infrastructure",
          fullDescription:
            "In Hindu civilization, 108 appears again and again as a signal of wholeness — in malas, temple canons, sacred name-garlands, and cosmic mappings.",
          facts: [
            "Order (108): structure, completion, and cosmic order.",
            "Power (Tiger Eye): courage, protection, and grounded focus.",
            "Daily 108-Second Ritual: stillness, breath, and touch of the anchor stone.",
            "Tribe and Movement: a 108 Tribe that wears, counts, posts, and lives by 108.",
          ],
        },
      },
    ],
  },

  structuredPractices: {
    title: "Structured Practices",
    tagline: "Grow Closer to God",
    buttonText: "Begin with Bhava:",
    list: [
      {
        id: "108-day",
        title: "108-Day Mantra Sādhana",
        hook: "One mantra. 108 days.",
        description: "Daily audio guidance, reflections, and gentle reminders transform repetition into devotion.",
        route: "/knowledge/108-day-sadhana",
      },
      {
        id: "40-day",
        title: "40-Day Gita Wisdom Path",
        hook: "One verse. Read & reflect.",
        description: "Allow timeless wisdom to become lived, daily understanding through slow, meditative study.",
        route: "/knowledge/40-day-gita-wisdom",
      },
      {
        id: "21-day",
        title: "21-Day Dhyāna Journey",
        hook: "Introduction to stillness.",
        description: "Designed for everyday life, featuring guided sessions that build gradually over three weeks.",
        route: "/knowledge/21-day-dhyan",
      },
    ],
  },

  // "The Tiger Eye Collection" cards on the Tiger Eye page (/knowledge/tiger-eye).
  tigerEyeCollection: {
    eyebrow: "Sacred Tools",
    headingPrefix: "The",
    headingAccent: "Tiger Eye Collection",
    subtitle: "Not merchandise. Sacred instruments for the disciplined path.",
    list: [
      {
        id: "mala",
        name: "Tiger Eye Mala — 108 Beads",
        tagline: "The Complete Sacred Discipline Tool",
        description: "Authentic 108-bead Tiger Eye mala, hand-knotted with red thread. Each bead is 8mm, natural stone. Comes with a ritual activation guide and silk pouch.",
        benefit: "For the seeker who commits to daily japa and sadhana.",
        cta: "Enquire Now",
        route: `/contact?subject=${encodeURIComponent("Tiger Eye Mala - 108 Beads")}`,
      },
      {
        id: "bracelet",
        name: "Tiger Eye Bracelet — 27 Beads",
        tagline: "Discipline on Your Wrist",
        description: "27-bead Tiger Eye bracelet (27 × 4 = 108). Wearable throughout the day as a constant reminder of your sankalpa and dharmic intention.",
        benefit: "For the modern devotee — office, travel, everywhere.",
        cta: "Explore This Tool",
        route: "/product/tiger-eye-bracelet",
      },
      {
        id: "starter-kit",
        name: "108 Ritual Starter Kit",
        tagline: "Your Complete Sacred Discipline System",
        description: "Includes: Tiger Eye pocket stone, 108-page guided sadhana journal, incense set (108 sticks), ritual activation card, and The Spiritual Company seal.",
        benefit: "For the seeker beginning the path of structured devotion.",
        cta: "Enquire Now",
        route: `/contact?subject=${encodeURIComponent("108 Ritual Starter Kit")}`,
      },
    ],
  },

  reflection: {
    label: "TODAY'S REFLECTION",
    image: "/krishna02.webp",
  },

  // Headings of the 4 card rows (their cards come from the Tiles admin section).
  tileSections: Object.fromEntries(
    Object.entries(categoryMapping).map(([category, v]) => [category, { title: v.displayTitle, subtitle: v.subtitle }]),
  ),
};

/** Where an uploaded image for a section / list entry is stored inside `items`. */
export const bhaktiImageKey = (section, id = "main") => `${section}__${id}`;

const isBlank = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const pick = (value, fallback) => (isBlank(value) ? fallback : value);

/** Only same-site paths are allowed as links (admin typos / external URLs can't break the page). */
export const safeRoute = (route, fallback = "") => {
  const r = typeof route === "string" ? route.trim() : "";
  return r.startsWith("/") && !r.startsWith("//") ? r : fallback;
};

/** Only #rrggbb colours are used in styles. */
export const safeColor = (color, fallback) => (/^#[0-9a-fA-F]{6}$/.test(color || "") ? color : fallback);

const asLines = (v) => (Array.isArray(v) ? v.map((s) => String(s)).filter((s) => s.trim() !== "") : []);

/**
 * Merge a saved list over the default list.
 * - No saved list (or an empty one) -> the defaults, so the section can never go blank.
 * - Saved entries are matched to defaults by id; blank fields fall back to the default value.
 * - Entries the admin added have no default, so they only carry what was typed.
 */
export function resolveList(defaults, saved, items, section) {
  const byId = Object.fromEntries(defaults.map((d) => [String(d.id), d]));
  const source = Array.isArray(saved) && saved.length ? saved : defaults;
  return source.map((entry) => {
    const d = byId[String(entry.id)] || {};
    const out = { ...d };
    Object.entries(entry).forEach(([k, v]) => {
      if (!isBlank(v)) out[k] = v;
    });
    if (Array.isArray(d.highlights) || Array.isArray(entry.highlights)) out.highlights = asLines(out.highlights);
    const uploaded = items?.[bhaktiImageKey(section, entry.id)]?.image;
    out.image = uploaded ? resolveHomepageImageUrl(uploaded) : d.image || PLACEHOLDER_IMAGE;
    return out;
  });
}

/** Fill every field of a section: the saved value when present, otherwise the default. */
function resolveFields(defaults, saved, keys) {
  const out = {};
  keys.forEach((k) => {
    out[k] = pick(saved?.[k], defaults[k]);
  });
  return out;
}

export function resolveBhaktiContent(saved = {}) {
  const D = BHAKTI_DEFAULTS;
  const items = saved.items || {};

  const heroUpload = items[bhaktiImageKey("hero")]?.image;
  const reflectionUpload = items[bhaktiImageKey("reflection")]?.image;

  return {
    hero: {
      ...resolveFields(D.hero, saved.hero, ["line1", "line2", "buttonText"]),
      buttonLink: safeRoute(saved.hero?.buttonLink, ""),
      image: heroUpload ? resolveHomepageImageUrl(heroUpload) : D.hero.image,
    },
    commitments: {
      ...resolveFields(D.commitments, saved.commitments, ["headingAccent", "headingPrimary"]),
      list: resolveList(D.commitments.list, saved.commitments?.list, items, "commitments").map((e) => ({
        ...e,
        route: safeRoute(e.route, ""),
        color: safeColor(e.color, "#470017"),
      })),
    },
    exploreWisdom: {
      ...resolveFields(D.exploreWisdom, saved.exploreWisdom, ["headingAccent", "headingRest", "buttonText"]),
      list: resolveList(D.exploreWisdom.list, saved.exploreWisdom?.list, items, "exploreWisdom").map((e) => ({
        ...e,
        route: safeRoute(e.route, ""),
      })),
    },
    tigerEye: {
      ...resolveFields(D.tigerEye, saved.tigerEye, ["buttonText"]),
      list: resolveList(D.tigerEye.list, saved.tigerEye?.list, items, "tigerEye").map((e) => {
        const color = safeColor(e.color, "#4A0B1D");
        // Keep the detail page (/knowledge/tiger-eye) in step with what is edited here.
        const expandedContent = { ...(e.expandedContent || {}), title: e.title };
        if (e.eyebrow) expandedContent.eyebrow = e.eyebrow;
        return { ...e, color, expandedContent };
      }),
    },
    structuredPractices: {
      ...resolveFields(D.structuredPractices, saved.structuredPractices, ["title", "buttonText"]),
      // The tagline may be cleared on purpose, so only fall back when it was never saved.
      tagline: saved.structuredPractices && "tagline" in saved.structuredPractices ? saved.structuredPractices.tagline || "" : D.structuredPractices.tagline,
      list: resolveList(D.structuredPractices.list, saved.structuredPractices?.list, items, "structuredPractices").map((e) => ({
        ...e,
        route: safeRoute(e.route, ""),
      })),
    },
    tigerEyeCollection: {
      ...resolveFields(D.tigerEyeCollection, saved.tigerEyeCollection, ["eyebrow", "headingPrefix", "headingAccent", "subtitle"]),
      list: resolveList(D.tigerEyeCollection.list, saved.tigerEyeCollection?.list, items, "tigerEyeCollection").map((e) => ({
        ...e,
        route: safeRoute(e.route, ""),
        // cards have no built-in picture: only show one when the admin uploaded it
        hasImage: !!items[bhaktiImageKey("tigerEyeCollection", e.id)]?.image,
      })),
    },
    reflection: {
      label: pick(saved.reflection?.label, D.reflection.label),
      image: reflectionUpload ? resolveHomepageImageUrl(reflectionUpload) : D.reflection.image,
    },
    tileSections: Object.fromEntries(
      Object.entries(D.tileSections).map(([category, d]) => [
        category,
        { title: pick(saved.tileSections?.[category]?.title, d.title), subtitle: pick(saved.tileSections?.[category]?.subtitle, d.subtitle) },
      ]),
    ),
  };
}

/** Content of the Bhakti page: what the admin saved, merged over the built-in defaults. */
export default function useBhaktiContent() {
  const saved = useHomepageSection(BHAKTI_KEY);
  return useMemo(() => resolveBhaktiContent(saved), [saved]);
}
