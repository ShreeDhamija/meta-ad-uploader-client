// The "Product photos and packaging" screen of the Add Product popup, shown
// for physical products. Everything on it is optional and can be added later
// on the product page, but static ads come out best with it:
//
//   • Pack photos are saved to the product's image library as "Hero product",
//     the images the static generator must reproduce exactly.
//   • Images from the account's other products can be reused (copied over).
//   • The packaging description is the pack in words (colours, cap, the exact
//     label lines), read next to the photo.
//   • The headline font is the account's, saved as soon as it is uploaded.
//
// The photos and description wait in the form until the product exists;
// saveProductVisuals() stores them right after it is created.
import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import { creativeApi } from "@/lib/creativeApi";
import { Check, Image as ImageIcon, Upload, X } from "./icons";
import { CsScrollArea } from "./ui";
import { usePaperLook } from "./theme";
import { BrandFontUpload, PaperTextarea } from "./views/BrandingEditor";
import "./paper/products.css";

export const EMPTY_VISUALS = { files: [], reuseIds: [], packaging: "" };
const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PACKAGING_MAX = 2000;

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

/** True when the screen has something to save. */
export const hasVisuals = (visuals) => Boolean(visuals.files.length || visuals.reuseIds.length || visuals.packaging.trim());

/**
 * Store the screen's photos, reused images and description on the new product.
 * Returns the parts that failed, so the caller can say so without blocking.
 */
export async function saveProductVisuals(productId, visuals) {
  const failed = [];
  for (const file of visuals.files) {
    try {
      await creativeApi.uploadAsset(productId, { dataBase64: await readAsDataUrl(file), assetType: "hero_product" });
    } catch { failed.push(file.name); }
  }
  if (visuals.reuseIds.length) {
    try {
      const result = await creativeApi.copyAssets(productId, visuals.reuseIds);
      if (result.failed?.length) failed.push(`${result.failed.length} reused image${result.failed.length === 1 ? "" : "s"}`);
    } catch { failed.push("the reused images"); }
  }
  if (visuals.packaging.trim()) {
    try { await creativeApi.savePackaging(productId, visuals.packaging.trim()); } catch { failed.push("the packaging description"); }
  }
  return failed;
}

export default function ProductVisualsFields({ brandId, value, onChange, disabled = false }) {
  const paper = usePaperLook();
  const set = (patch) => onChange({ ...value, ...patch });
  const [photoError, setPhotoError] = useState(null);
  // The account's other products' images, for reuse.
  const [brandAssets, setBrandAssets] = useState(null);
  // The account's headline font (saved straight away by BrandFontUpload).
  const [font, setFont] = useState(null);

  useEffect(() => {
    if (!brandId) return undefined;
    let live = true;
    setBrandAssets(null);
    creativeApi.getBrandAssets(brandId).then((r) => { if (live) setBrandAssets(r.assets || []); }).catch(() => { if (live) setBrandAssets([]); });
    creativeApi.getBranding(brandId).then((r) => { if (live) setFont(r.font || null); }).catch(() => {});
    return () => { live = false; };
  }, [brandId]);

  // Previews for the chosen files; revoked when the list changes.
  const previews = useMemo(() => value.files.map((file) => ({ file, url: URL.createObjectURL(file) })), [value.files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const addFiles = (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = "";
    setPhotoError(null);
    const images = chosen.filter((file) => file.type.startsWith("image/"));
    const fitting = images.filter((file) => file.size <= MAX_PHOTO_BYTES);
    const room = MAX_PHOTOS - value.files.length;
    if (images.length < chosen.length) setPhotoError("Only images can be added here (PNG, JPG or WebP).");
    else if (fitting.length < images.length) setPhotoError("Each photo must be under 10 MB.");
    else if (fitting.length > room) setPhotoError(`Up to ${MAX_PHOTOS} photos here. Add more later on the product page.`);
    if (fitting.length && room > 0) set({ files: [...value.files, ...fitting.slice(0, room)] });
  };
  const removeFile = (file) => set({ files: value.files.filter((f) => f !== file) });
  const toggleReuse = (id) => set({ reuseIds: value.reuseIds.includes(id) ? value.reuseIds.filter((x) => x !== id) : [...value.reuseIds, id] });

  const packagingPlaceholder = "e.g. White squeeze tube with a matte black flip cap. Logo in dark green. Label reads: “Daily Barrier Cream”, “50 ml”.";
  const reuse = brandAssets?.length ? (
    <div className={paper ? "csp-field" : "space-y-2"}>
      <span className={paper ? "csp-label" : "text-sm font-medium text-gray-700"}>Reuse images from your other products</span>
      <span className={paper ? "csp-hint" : "block text-xs leading-relaxed text-gray-400"}>Pick any that show this product too, or the logo. They&apos;re copied to this product.</span>
      <CsScrollArea className={paper ? "csp-pv-reuse" : "rounded-2xl border border-gray-200"} viewportClassName="max-h-[228px]">
        <div className="csp-pv-grid">
          {brandAssets.map((asset) => {
            const picked = value.reuseIds.includes(asset.id);
            return (
              <button key={asset.id} type="button" disabled={disabled} aria-pressed={picked} onClick={() => toggleReuse(asset.id)}
                className={`csp-pv-tile ${picked ? "is-picked" : ""}`} title={`${asset.productName} · ${String(asset.assetType || "").replaceAll("_", " ")}`}>
                <img src={asset.imageUrl || asset.assetUrl} alt="" loading="lazy" />
                <span className="csp-pv-tile__name">{asset.productName}</span>
                {picked && <span className="csp-pv-tile__check" aria-hidden="true"><Check /></span>}
              </button>
            );
          })}
        </div>
      </CsScrollArea>
    </div>
  ) : null;

  const photos = (
    <div className={paper ? "csp-field" : "space-y-2"}>
      <span className={paper ? "csp-label" : "text-sm font-medium text-gray-700"}>Pack photos <span className={paper ? "csp-pr-soft" : "font-normal text-gray-400"}>(optional)</span></span>
      <span className={paper ? "csp-hint" : "block text-xs leading-relaxed text-gray-400"}>A clear shot of the product or its pack, ideally on a plain background. Static ads reproduce it exactly.</span>
      {value.files.length < MAX_PHOTOS && (
        <label className={paper ? "csp-pr-drop" : "flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-dashed border-gray-300 px-5 py-6 text-center text-sm text-gray-500 hover:bg-gray-50"}>
          <Upload aria-hidden="true" className={paper ? undefined : "h-5 w-5 text-gray-400"} />
          <strong className={paper ? undefined : "font-medium text-gray-800"}>Choose photos</strong>
          <span>PNG, JPG or WebP, up to {MAX_PHOTOS}</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={addFiles} className="sr-only" disabled={disabled} />
        </label>
      )}
      {previews.length > 0 && (
        <div className="csp-pv-grid">
          {previews.map(({ file, url }) => (
            <div key={url} className="csp-pv-tile is-picked">
              <img src={url} alt={file.name} />
              <button type="button" disabled={disabled} onClick={() => removeFile(file)} aria-label={`Remove ${file.name}`} className="csp-pv-tile__remove"><X /></button>
            </div>
          ))}
        </div>
      )}
      {photoError && <span className={paper ? "csp-hint csp-pr-error" : "block text-xs text-red-600"}>{photoError}</span>}
    </div>
  );

  const packaging = (
    <label className={paper ? "csp-field" : "block space-y-2"}>
      <span className={paper ? "csp-label" : "block text-sm font-medium text-gray-700"}>Packaging description <span className={paper ? "csp-pr-soft" : "font-normal text-gray-400"}>(optional)</span></span>
      <span className={paper ? "csp-hint" : "block text-xs leading-relaxed text-gray-400"}>The pack in words: its colour, the cap, the logo colour and the exact lines printed on the label. Keeps the label text right.</span>
      {paper
        ? <PaperTextarea minRows={3} maxHeight={180} value={value.packaging} maxLength={PACKAGING_MAX} disabled={disabled} onChange={(e) => set({ packaging: e.target.value })} placeholder={packagingPlaceholder} />
        : <textarea rows={3} value={value.packaging} maxLength={PACKAGING_MAX} disabled={disabled} onChange={(e) => set({ packaging: e.target.value })} placeholder={packagingPlaceholder}
            className="block w-full resize-y rounded-2xl border border-gray-300 bg-white px-3 py-2.5 text-sm leading-relaxed shadow placeholder:text-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500" />}
    </label>
  );

  return (
    <div className={paper ? "csp-pr-setup" : "space-y-4"}>
      <div className={paper ? "csp-pr-note" : "cs-setup-tracker-note"}>
        <ImageIcon aria-hidden="true" className={paper ? undefined : "h-5 w-5 shrink-0 text-[#854413]"} />
        <p>
          <strong>All optional.</strong> You can add these later on the product page, but they give the best results in static ads: without a photo, statics have to work from the website.
        </p>
      </div>
      <section className={paper ? "csp-pr-group" : "space-y-4 rounded-2xl border border-gray-200 px-5 py-4"}>
        {photos}
        {reuse}
      </section>
      <section className={paper ? "csp-pr-group" : "rounded-2xl border border-gray-200 px-5 py-4"}>{packaging}</section>
      <section className={paper ? "csp-pr-group" : "rounded-2xl border border-gray-200 px-5 py-4"}>
        <BrandFontUpload clientId={brandId} font={font} onChange={setFont} />
        <span className={paper ? "csp-hint" : "mt-2 block text-xs leading-relaxed text-gray-400"}>The font is shared by every product in this account.</span>
      </section>
    </div>
  );
}

ProductVisualsFields.propTypes = {
  brandId: PropTypes.string,
  value: PropTypes.shape({ files: PropTypes.array, reuseIds: PropTypes.array, packaging: PropTypes.string }).isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
};
