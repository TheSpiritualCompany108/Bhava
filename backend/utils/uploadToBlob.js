import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { put } from "@vercel/blob";
import { detectFileType } from "./security.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Uploads a multer memory-storage file (req.file).
// Validates magic bytes so spoofed MIME/extensions are rejected, then uploads to Vercel Blob or backend/uploads.
export async function uploadToBlob(file, folder = "tiles", { kind = "image" } = {}) {
  const detected = detectFileType(file?.buffer, kind);
  if (!detected) {
    const msg =
      kind === "audio"
        ? "Unsupported audio format. Please upload MP3, WAV, M4A, AAC, OGG, FLAC, or WebM audio."
        : "Invalid or unsupported image format. Only PNG, JPG, WebP, GIF, or AVIF images are allowed.";
    throw Object.assign(new Error(msg), { status: 415 });
  }

  const safeFolder =
    String(folder || "tiles")
      .split("/")
      .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ""))
      .filter(Boolean)
      .join("/") || "tiles";

  const safeName = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${detected.ext}`;

  // If Vercel Blob token is configured, use Vercel Blob
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const filename = `${safeFolder}/${safeName}`;
      const blob = await put(filename, file.buffer, {
        access: "public",
        contentType: detected.mime,
        addRandomSuffix: true,
      });
      return blob.url;
    } catch (blobErr) {
      console.warn("Vercel Blob upload failed, falling back to local storage:", blobErr.message);
    }
  }

  // Local filesystem fallback: write file to backend/uploads
  const uploadsDir = path.join(__dirname, "..", "uploads", safeFolder);
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const targetPath = path.join(uploadsDir, safeName);

  await fs.promises.writeFile(targetPath, file.buffer);
  return `/uploads/${safeFolder}/${safeName}`;
}
