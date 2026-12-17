import { buildMetaFeedXml, feedImageJpeg, feedOrigins } from "../services/metaFeedService.js";

// Both handlers are public on purpose: Meta's crawler fetches them without a login, cookie or Origin header.

// GET /meta-feed.xml
export async function metaFeed(req, res) {
  try {
    const body = await buildMetaFeedXml(feedOrigins(req));
    res.set({
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600",
      "Access-Control-Allow-Origin": "*",
    });
    res.status(200).send(body);
  } catch (e) {
    console.error("meta feed error:", e);
    // A non-200 makes Meta keep the last good copy of the catalogue instead of emptying it
    res.status(503).type("text/plain").send("Feed temporarily unavailable.");
  }
}

// GET /meta-feed/image/:kind/:slug/:n.jpg
export async function metaFeedImage(req, res) {
  try {
    const { kind, slug } = req.params;
    const n = Number(req.params.n);
    if (!["product", "bundle"].includes(kind) || !/^[a-z0-9-]{1,100}$/.test(slug) || !Number.isInteger(n) || n < 0 || n > 20) {
      return res.status(404).type("text/plain").send("Not found.");
    }
    const jpeg = await feedImageJpeg(kind, slug, n, feedOrigins(req));
    if (!jpeg) return res.status(404).type("text/plain").send("Not found.");
    res.set({
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=86400, s-maxage=2592000",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    res.status(200).send(jpeg);
  } catch (e) {
    console.error("meta feed image error:", e);
    res.status(503).type("text/plain").send("Image temporarily unavailable.");
  }
}
