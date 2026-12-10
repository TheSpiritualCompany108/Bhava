import mongoose from "mongoose";
import Quote from "../models/Quote.js";
import HomepageSection from "../models/HomepageSection.js";
import { asString } from "../utils/security.js";

export const createQuote = async (req, res, next) => {
  try {
    const reflection = asString(req.body?.reflection, 2000);
    const text = asString(req.body?.text, 2000);
    const reference = asString(req.body?.reference, 300);
    const quote = await Quote.create({ reflection, text, reference, isActive: !!req.body?.isActive });
    res.status(201).json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
};

export const listQuotes = async (req, res, next) => {
  try {
    const quotes = await Quote.find().sort({ createdAt: -1 });
    res.json({ success: true, data: quotes });
  } catch (err) {
    next(err);
  }
};

export const getQuote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid quote id" });
    }
    const quote = await Quote.findById(req.params.id);
    if (!quote)
      return res
        .status(404)
        .json({ success: false, message: "Quote not found" });
    res.json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
};

export const updateQuote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid quote id" });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const updates = {};
    if (typeof body.reflection === "string") updates.reflection = body.reflection.trim().slice(0, 2000);
    if (typeof body.text === "string") updates.text = body.text.trim().slice(0, 2000);
    if (typeof body.reference === "string") updates.reference = body.reference.trim().slice(0, 300);
    if (typeof body.isActive === "boolean") updates.isActive = body.isActive;
    const quote = await Quote.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!quote)
      return res
        .status(404)
        .json({ success: false, message: "Quote not found" });
    res.json({ success: true, data: quote });
  } catch (err) {
    next(err);
  }
};

export const deleteQuote = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid quote id" });
    }
    const quote = await Quote.findByIdAndDelete(req.params.id);
    if (!quote)
      return res
        .status(404)
        .json({ success: false, message: "Quote not found" });
    res.json({ success: true, message: "Quote deleted" });
  } catch (err) {
    next(err);
  }
};

// Public: quotes marked "Live" for the homepage rotation, falling back to all quotes
export const getLiveQuotes = async (req, res, next) => {
  try {
    let quotes = await Quote.find({ isActive: true }).sort({ createdAt: 1 });
    if (quotes.length === 0) quotes = await Quote.find().sort({ createdAt: 1 });
    res.json({ success: true, data: quotes });
  } catch (err) {
    next(err);
  }
};

// ───────────────────────── Share card + link preview ─────────────────────────
// Public share links: the page carries Open Graph tags so WhatsApp / Facebook / X
// show the quote card image in the message, and humans are sent on to the site.

const SITE_URL = (() => {
  const u = String(process.env.CLIENT_URL || "").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(u) ? u : "https://www.bhavaglobal.com";
})();

// encodeURIComponent leaves ' ( ) ! * alone; encode them too so the URL is safe everywhere
const encodeQ = (v) => encodeURIComponent(v).replace(/['()!*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

const cleanShareText = (v, max) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Resolve the quote to share: a saved quote by id, or text/ref passed in the link. */
async function resolveShareQuote(req) {
  if (req.params.id) {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    const q = await Quote.findById(req.params.id).lean();
    if (!q) return null;
    return { text: cleanShareText(q.text, 600), ref: cleanShareText(q.reference, 120) };
  }
  const text = cleanShareText(req.query?.t, 600);
  const ref = cleanShareText(req.query?.r, 120);
  if (!text) return null;
  return { text, ref };
}

function publicBase(req) {
  // trust proxy is on, so req.protocol reflects x-forwarded-proto behind Vercel
  return `${req.protocol}://${req.get("host")}`;
}

/** The "Today's Reflection" picture: what the admin uploaded on the Bhakti page, else the site's default one. */
async function getReflectionPhotoUrl() {
  try {
    const doc = await HomepageSection.findOne({ key: "bhaktiPage" }).lean();
    const uploaded = doc?.data?.items?.reflection__main?.image;
    if (typeof uploaded === "string" && /^https:\/\//i.test(uploaded)) return uploaded;
  } catch {
    /* fall through to the default picture */
  }
  return `${SITE_URL}/krishna02.webp`;
}

export const getShareCardImage = async (req, res, next) => {
  try {
    const quote = await resolveShareQuote(req);
    if (!quote) return res.status(404).json({ success: false, message: "Quote not found" });
    const { renderQuoteCard } = await import("../utils/quoteCard.js");
    const png = await renderQuoteCard(quote.text, quote.ref, await getReflectionPhotoUrl());
    res.setHeader("Content-Type", "image/jpeg");
    // Same quote always yields the same image, so it can be cached hard
    // Includes the admin-managed reflection photo, so don't cache it for long
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
    res.send(png);
  } catch (err) {
    next(err);
  }
};

export const getSharePage = async (req, res, next) => {
  try {
    const quote = await resolveShareQuote(req);
    if (!quote) return res.redirect(302, `${SITE_URL}/knowledge`);

    const base = publicBase(req);
    const qs = req.params.id ? "" : `?t=${encodeQ(quote.text)}&r=${encodeQ(quote.ref)}`;
    const pageUrl = req.params.id ? `${base}/api/quotes/share/${req.params.id}` : `${base}/api/quotes/share${qs}`;
    const imageUrl = req.params.id
      ? `${base}/api/quotes/share/${req.params.id}/card.png`
      : `${base}/api/quotes/share-card.png${qs}`;
    const target = `${SITE_URL}/knowledge`;

    const title = "Today's Reflection — Bhava:";
    const desc = quote.ref ? `“${quote.text}” — ${quote.ref}` : `“${quote.text}”`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600");
    // Allow the preview crawlers; humans are redirected by the script below
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="description" content="${escapeHtml(desc)}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Bhava: The Spiritual Company" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(desc)}" />
<meta property="og:url" content="${escapeHtml(pageUrl)}" />
<meta property="og:image" content="${escapeHtml(imageUrl)}" />
<meta property="og:image:type" content="image/jpeg" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(desc)}" />
<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
<link rel="canonical" href="${escapeHtml(target)}" />
<script>location.replace(${JSON.stringify(target)});</script>
</head>
<body style="font-family:Georgia,serif;background:#F2EDE3;color:#5C1E1E;text-align:center;padding:48px 20px">
<p>${escapeHtml(desc)}</p>
<p><a href="${escapeHtml(target)}" style="color:#4A0B1D">Continue to Bhava:</a></p>
</body>
</html>`);
  } catch (err) {
    next(err);
  }
};
