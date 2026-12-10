import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(__dirname, "..", "assets");

// Bundled free serif (Cormorant Garamond, OFL) — serverless Linux has no system fonts.
const FONT = "BhavaCardSerif";
const FONT_BOLD = "BhavaCardSerifBold";
let fontsReady = false;
function ensureFonts() {
  if (fontsReady) return;
  GlobalFonts.registerFromPath(path.join(ASSETS, "fonts", "CormorantGaramond-Medium.woff"), FONT);
  GlobalFonts.registerFromPath(path.join(ASSETS, "fonts", "CormorantGaramond-SemiBold.woff"), FONT_BOLD);
  fontsReady = true;
}

let logoPromise = null;
function getLogo() {
  if (!logoPromise) {
    logoPromise = loadImage(path.join(ASSETS, "logo.webp")).catch(() => null);
  }
  return logoPromise;
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Render the "Today's Reflection" share card as a PNG (1200x630, the size
 * WhatsApp / Facebook / X use for large link previews).
 * Same design as the in-page share popup: dark frame, cream card with border,
 * maroon quote, divider, reference and the BHAVA: logo.
 */
export async function renderQuoteCard(quoteText, refText) {
  ensureFonts();
  const W = 1200;
  const H = 630;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Outer dark background
  ctx.fillStyle = "#1C1714";
  ctx.fillRect(0, 0, W, H);

  // Card
  const pad = 28;
  const cx = pad;
  const cy = pad;
  const cw = W - pad * 2;
  const ch = H - pad * 2;
  roundedRect(ctx, cx, cy, cw, ch, 30);
  ctx.fillStyle = "#F2EDE3";
  ctx.fill();
  ctx.strokeStyle = "rgba(160,60,40,0.45)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Quote text: shrink font until it fits the space above ref + logo
  const textW = cw - 220;
  const maxTextH = ch - 210; // room for divider, reference and logo
  let fontSize = 44;
  let lines = [];
  let lineH = 0;
  for (; fontSize >= 22; fontSize -= 2) {
    ctx.font = `500 ${fontSize}px ${FONT}`;
    lines = wrapText(ctx, quoteText, textW);
    lineH = fontSize * 1.42;
    if (lines.length * lineH <= maxTextH) break;
  }
  const textH = lines.length * lineH;

  const dividerGap = 26;
  const refH = 34;
  const logoRowH = 64;
  const contentH = textH + dividerGap + refH + 14 + logoRowH;
  const startY = cy + (ch - contentH) / 2;

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#5C1E1E";
  ctx.font = `500 ${fontSize}px ${FONT}`;
  lines.forEach((ln, i) => ctx.fillText(ln, W / 2, startY + i * lineH));

  // Divider
  const divY = startY + textH + dividerGap / 2 + 4;
  ctx.strokeStyle = "rgba(160,60,40,0.4)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 50, divY);
  ctx.lineTo(W / 2 + 50, divY);
  ctx.stroke();

  // Reference
  const refY = divY + 18;
  ctx.fillStyle = "#9B3A2A";
  ctx.font = `600 20px ${FONT_BOLD}`;
  ctx.letterSpacing = "3px";
  ctx.fillText(String(refText || "").toUpperCase(), W / 2, refY);
  ctx.letterSpacing = "0px";

  // BHAVA: logo row (logo + word + orange colon), centred
  const logoY = refY + refH + 14;
  const logo = await getLogo();
  const logoSize = 52;
  ctx.font = `600 38px ${FONT_BOLD}`;
  const bhavaW = ctx.measureText("BHAVA").width;
  const colonW = ctx.measureText(":").width;
  const gap = 12;
  const rowW = (logo ? logoSize + gap : 0) + bhavaW + 4 + colonW;
  let x = W / 2 - rowW / 2;
  if (logo) {
    ctx.drawImage(logo, x, logoY, logoSize, logoSize);
    x += logoSize + gap;
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const midY = logoY + logoSize / 2 + 2;
  ctx.fillStyle = "#1A4A2E";
  ctx.fillText("BHAVA", x, midY);
  ctx.fillStyle = "#E07820";
  ctx.fillText(":", x + bhavaW + 4, midY);

  return canvas.toBuffer("image/png");
}
