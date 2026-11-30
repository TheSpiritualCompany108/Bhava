import net from "node:net";

const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Recursively strip MongoDB operator keys (`$...`) and prototype-pollution keys
 * from request payloads in-place without altering valid strings, URLs, or dots in values.
 */
export function stripUnsafeKeys(val) {
  if (!val || typeof val !== "object") return val;
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i += 1) stripUnsafeKeys(val[i]);
    return val;
  }
  for (const key of Object.keys(val)) {
    if (key.startsWith("$") || BLOCKED_KEYS.has(key)) {
      delete val[key];
    } else {
      stripUnsafeKeys(val[key]);
    }
  }
  return val;
}

/** Express middleware that removes `$`-prefixed and prototype-pollution keys from body, query, and params. */
export function sanitizeRequestInputs(req, _res, next) {
  stripUnsafeKeys(req.body);
  stripUnsafeKeys(req.query);
  stripUnsafeKeys(req.params);
  next();
}

/** Escape regex metacharacters before passing user strings to `new RegExp(...)`. */
export const escapeRegex = (value) =>
  String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Coerce to trimmed string only when the value is actually a string (rejects `{ "$gt": "" }` objects). */
export const asString = (value, maxLen = 4000) =>
  typeof value === "string" ? value.trim().slice(0, maxLen) : "";

const DATA_IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Validate a stored/displayed URL field (avatar, imageUrl, link) against dangerous schemes (`javascript:`, `vbscript:`, HTML `data:`).
 * Allows empty strings, single-slash relative paths (`/uploads/...`, `/Products/...`), and `http(s)://` URLs.
 */
export function isSafeUrl(raw, { allowRelative = true, allowDataImage = false } = {}) {
  if (raw === undefined || raw === null) return true;
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s) return true;
  if (/[\u0000-\u001F\u007F]/.test(s)) return false;
  if (allowDataImage && DATA_IMAGE_RE.test(s)) return true;
  if (allowRelative && s.startsWith("/") && !s.startsWith("//")) return true;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

const PRIVATE_V4_RE = /^(127\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/;

function isBlockedHost(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  const ipKind = net.isIP(h);
  if (ipKind === 4) return PRIVATE_V4_RE.test(h);
  if (ipKind === 6) return h === "::1" || h === "::" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd");
  return false;
}

/** Validate an outbound or external public HTTP(S) URL (blocks localhost, private networks, metadata IPs). */
export function isSafePublicHttpUrl(raw, { httpsOnly = false } = {}) {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s)) return false;
  try {
    const u = new URL(s);
    if (httpsOnly ? u.protocol !== "https:" : u.protocol !== "https:" && u.protocol !== "http:") return false;
    return !isBlockedHost(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Outbound `fetch` guard: enforces allowed HTTPS hosts (SSRF defense), blocks unexpected redirects, and applies a timeout.
 */
export async function safeFetch(url, options = {}, { allowedHosts = [], timeoutMs = 10000 } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || isBlockedHost(parsed.hostname)) {
    throw new Error("Blocked unsafe outbound URL");
  }
  if (allowedHosts.length > 0 && !allowedHosts.includes(parsed.hostname.toLowerCase())) {
    throw new Error(`Disallowed outbound host: ${parsed.hostname}`);
  }
  const signals = [AbortSignal.timeout(timeoutMs)];
  if (options.signal) signals.push(options.signal);
  const signal = signals.length > 1 && AbortSignal.any ? AbortSignal.any(signals) : signals[0];
  return fetch(parsed.toString(), {
    ...options,
    redirect: "error",
    signal,
  });
}

const ASCII = (buf, start, end) => buf.subarray(start, end).toString("ascii");

function detectImageBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  const head6 = ASCII(buf, 0, 6);
  if (head6 === "GIF87a" || head6 === "GIF89a") {
    return { ext: "gif", mime: "image/gif" };
  }
  if (ASCII(buf, 0, 4) === "RIFF" && ASCII(buf, 8, 12) === "WEBP") {
    return { ext: "webp", mime: "image/webp" };
  }
  if (ASCII(buf, 4, 8) === "ftyp") {
    const boxSize = Math.min(buf.length, Math.max(16, buf.readUInt32BE(0)));
    const brands = ASCII(buf, 8, Math.min(boxSize, 64));
    if (brands.includes("avif") || brands.includes("avis")) {
      return { ext: "avif", mime: "image/avif" };
    }
  }
  return null;
}

function detectAudioBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (ASCII(buf, 0, 3) === "ID3") return { ext: "mp3", mime: "audio/mpeg" };
  // MPEG ADTS / MP3 frame sync (0xFFE0 mask)
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    // ADTS AAC (layer === 00 -> (b1 & 0x06) === 0) vs MP3
    return (buf[1] & 0x06) === 0
      ? { ext: "aac", mime: "audio/aac" }
      : { ext: "mp3", mime: "audio/mpeg" };
  }
  if (buf.length >= 12 && ASCII(buf, 0, 4) === "RIFF" && ASCII(buf, 8, 12) === "WAVE") {
    return { ext: "wav", mime: "audio/wav" };
  }
  if (ASCII(buf, 0, 4) === "OggS") return { ext: "ogg", mime: "audio/ogg" };
  if (ASCII(buf, 0, 4) === "fLaC") return { ext: "flac", mime: "audio/flac" };
  if (buf.length >= 12 && ASCII(buf, 0, 4) === "FORM" && (ASCII(buf, 8, 12) === "AIFF" || ASCII(buf, 8, 12) === "AIFC")) {
    return { ext: "aiff", mime: "audio/aiff" };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: "webm", mime: "audio/webm" };
  }
  if (buf.length >= 12 && ASCII(buf, 4, 8) === "ftyp") {
    const boxSize = Math.min(buf.length, Math.max(16, buf.readUInt32BE(0)));
    const brands = ASCII(buf, 8, Math.min(boxSize, 64));
    if (/M4A |M4B |mp41|mp42|isom|iso2|dash|3gp/i.test(brands)) {
      return { ext: "m4a", mime: "audio/mp4" };
    }
  }
  return null;
}

function detectCsvBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return null;
  // Reject NUL bytes (binary executables/archives) and common binary headers
  if (buf.includes(0x00)) return null;
  if (ASCII(buf, 0, 5) === "%PDF-" || ASCII(buf, 0, 2) === "MZ" || ASCII(buf, 0, 2) === "PK") return null;
  return { ext: "csv", mime: "text/csv" };
}

/** Validate uploaded file bytes by kind ("image" | "audio" | "csv"). Returns `{ ext, mime }` or `null`. */
export function detectFileType(buffer, kind = "image") {
  if (kind === "image") return detectImageBytes(buffer);
  if (kind === "audio") return detectAudioBytes(buffer);
  if (kind === "csv") return detectCsvBytes(buffer);
  return null;
}

/** Express security headers middleware (preserving cross-origin static asset reads cleanly). */
export function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Permissions-Policy", "camera=(), geolocation=()");
  next();
}
