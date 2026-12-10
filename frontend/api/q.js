/* global process, Buffer */
// Vercel serverless function: serves the quote share links under the site's own
// domain (https://<site>/q/share/<id>) by relaying the backend's share page and
// card image. The backend address comes from the VITE_API_URL env var that the
// site already uses, so nothing needs to be configured by hand.

const ALLOWED = [
  /^share$/,
  /^share-card\.png$/,
  /^share\/[a-f0-9]{24}$/i,
  /^share\/[a-f0-9]{24}\/card\.png$/i,
];

const clip = (v, n) => String(Array.isArray(v) ? v[0] : v ?? "").slice(0, n);

export default async function handler(req, res) {
  const siteHost = req.headers["x-forwarded-host"] || req.headers.host || "www.bhavaglobal.com";
  const siteOrigin = `https://${String(siteHost).split(",")[0].trim()}`;
  const toSite = () => {
    res.statusCode = 302;
    res.setHeader("Location", `${siteOrigin}/knowledge`);
    res.end();
  };

  const apiBase = String(process.env.VITE_API_URL || process.env.API_URL || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(apiBase) || req.method !== "GET") return toSite();

  const p = clip(req.query?.p, 80).replace(/^\/+|\/+$/g, "");
  if (!ALLOWED.some((re) => re.test(p))) return toSite();

  const qs = new URLSearchParams();
  if (req.query?.t) qs.set("t", clip(req.query.t, 600));
  if (req.query?.r) qs.set("r", clip(req.query.r, 120));
  const target = `${apiBase}/api/quotes/${p}${qs.toString() ? `?${qs}` : ""}`;

  try {
    const upstream = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(9000) });
    if (!upstream.ok) return toSite();

    const type = upstream.headers.get("content-type") || "";
    const cache = upstream.headers.get("cache-control");
    if (cache) res.setHeader("Cache-Control", cache);
    res.setHeader("Content-Type", type);

    if (type.includes("text/html")) {
      // Point every backend share URL in the page (og:url, og:image, ...) at this site
      const backendQuotes = `${new URL(apiBase).origin}/api/quotes/`;
      const html = (await upstream.text()).split(backendQuotes).join(`${siteOrigin}/q/`);
      res.statusCode = 200;
      return res.end(html);
    }

    res.statusCode = 200;
    return res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    return toSite();
  }
}
