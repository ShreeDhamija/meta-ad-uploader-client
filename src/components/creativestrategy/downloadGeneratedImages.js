import { Zip, ZipPassThrough } from "fflate";
import pLimit from "p-limit";
import { creativeApi } from "@/lib/creativeApi";

const EXTENSIONS = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

// One part of a file name: lower-case words joined with hyphens, only a-z, 0-9
// and "-", at most `max` characters and cut between words when it is longer.
const namePart = (value, max) => {
  const words = String(value ?? "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (words.length <= max) return words;
  const end = words.slice(0, max + 1).lastIndexOf("-");
  return end > 0 ? words.slice(0, end) : words.slice(0, max);
};

// brand_product_format_text_ratio_vN, leaving out the parts an image doesn't have.
const baseName = (item, { brand, product, formatNames }) => {
  const meta = item.briefMeta || {};
  const text = item.headline || item.persona || meta.weekly_idea_title || meta.brief_title;
  const variation = Number(meta.variation_index);
  const parts = [
    namePart(brand, 24),
    // An ad from a mix carries its own product's name; the rest share the one given for the download.
    namePart(item.productName || product, 24),
    namePart(formatNames?.[item.formatSlug] || item.formatSlug, 28),
    namePart(text, 40),
    namePart(String(meta.aspect_ratio || "").replace(":", "x"), 12),
    Number.isFinite(variation) && variation > 0 ? `v${variation}` : "",
  ].filter(Boolean);
  return parts.join("_") || "static";
};

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const save = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

/**
 * Download generated images: one image as the file itself, several as a zip.
 * `items` are the image versions to fetch ({ id, formatSlug, headline, persona,
 * briefMeta, and productName when it differs per image }); `names` is { brand, product, formatNames: { slug: display name } }
 * for the file names. Returns the ones that failed as [{ id, error }].
 */
export async function downloadGeneratedImages(items, onProgress, isCurrent, names = {}) {
  const failures = [];
  const fetched = new Array(items.length).fill(null);
  let completed = 0;
  const limit = pLimit(4);
  await Promise.all(items.map((item, index) => limit(async () => {
    if (!isCurrent()) return;
    try {
      const blob = await creativeApi.downloadGenerated(item.id);
      fetched[index] = { blob, extension: EXTENSIONS[blob.type] || "png" };
    } catch (error) {
      failures.push({ id: item.id, error: error.message });
    }
    onProgress(++completed);
  })));
  if (!isCurrent()) return failures;

  // Named in the order the images were chosen, so a repeat download gives the same names.
  const used = new Set();
  const files = [];
  fetched.forEach((entry, index) => {
    if (!entry) return;
    const base = baseName(items[index], names);
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base}-${n}`;
    used.add(name);
    files.push({ blob: entry.blob, name: `${name}.${entry.extension}` });
  });
  if (!files.length) return failures;

  // A single image needs no zip.
  if (files.length === 1) {
    save(files[0].blob, files[0].name);
    return failures;
  }

  // Images are already compressed: store them as-is.
  const chunks = [];
  let archiveError;
  const archive = new Zip((error, data) => {
    if (error) archiveError = error;
    else chunks.push(new Blob([data]));
  });
  for (const { blob, name } of files) {
    const file = new ZipPassThrough(name);
    archive.add(file);
    file.push(new Uint8Array(await blob.arrayBuffer()), true);
  }
  archive.end();
  if (archiveError) throw archiveError;
  if (!isCurrent()) return failures;
  const zipName = [namePart(names.brand, 24), namePart(names.product, 24), "statics", localDate()].filter(Boolean).join("_");
  save(new Blob(chunks, { type: "application/zip" }), `${zipName}.zip`);
  return failures;
}
