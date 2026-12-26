// The photos screen of the Add Product popup: "Product photos and packaging"
// for physical products, "App screenshots" for software. Everything on it is
// optional and can be added later on the product page, but static ads come out
// best with it:
//
//   • Packaging photos are saved to the product's images as "Hero product" and
//     app screenshots as "UI screenshot": the images the static generator must
//     reproduce exactly.
//   • Images from the account's other products can be reused (copied over).
//   • The packaging description (physical products only) is the pack in words
//     (colours, cap, the exact label lines), read next to the photo.
//   • The fonts are the account's, saved as soon as they are added.
//
// The photos and description wait in the form until the product exists;
// saveProductVisuals() stores them right after it is created.
import PropTypes from "prop-types";
import { useEffect, useMemo, useRef, useState } from "react";
import { creativeApi } from "@/lib/creativeApi";
import { Check, Upload, X } from "./icons";
import { CsScrollArea } from "./ui";
import { BrandFontUpload, PaperTextarea } from "./views/BrandingEditor";
import { defaultAssetType } from "./views/ProductImages";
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
 * The photos are tagged for the product type (app screenshots for software).
 * Returns the parts that failed, so the caller can say so without blocking.
 */
export async function saveProductVisuals(productId, visuals, productType) {
  const failed = [];
  const assetType = defaultAssetType(productType);
  for (const file of visuals.files) {
    try {
      await creativeApi.uploadAsset(productId, { dataBase64: await readAsDataUrl(file), assetType });
    } catch { failed.push(file.name); }
  }
  if (visuals.reuseIds.length) {
    try {
      const result = await creativeApi.copyAssets(productId, visuals.reuseIds);
      if (result.failed?.length) failed.push(`${result.failed.length} reused image${result.failed.length === 1 ? "" : "s"}`);
    } catch { failed.push("the reused images"); }
  }
  // Only a physical product has a pack to describe (the text may be left over from before the type was changed).
  if (productType === "physical" && visuals.packaging.trim()) {
    try { await creativeApi.savePackaging(productId, visuals.packaging.trim()); } catch { failed.push("the packaging description"); }
  }
  return failed;
}

const NO_FONTS = { headline: null, subhead: null, body: null };

export default function ProductVisualsFields({ brandId, productType = "physical", value, onChange, disabled = false }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const isApp = productType === "saas";
  const noun = isApp ? "screenshot" : "photo";
  const [photoError, setPhotoError] = useState(null);
  const photoInput = useRef(null);
  // The account's other products' images, for reuse.
  const [brandAssets, setBrandAssets] = useState(null);
  // The account's fonts by role (BrandFontUpload saves them itself).
  const [fontRoles, setFontRoles] = useState(NO_FONTS);

  useEffect(() => {
    if (!brandId) return undefined;
    let live = true;
    setBrandAssets(null);
    creativeApi.getBrandAssets(brandId).then((r) => { if (live) setBrandAssets(r.assets || []); }).catch(() => { if (live) setBrandAssets([]); });
    setFontRoles(NO_FONTS);
    creativeApi.getBranding(brandId).then((r) => { if (live) setFontRoles({ ...NO_FONTS, headline: r.font || null, ...r.fontRoles }); }).catch(() => {});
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
    else if (fitting.length < images.length) setPhotoError(`Each ${noun} must be under 10 MB.`);
    else if (fitting.length > room) setPhotoError(`Up to ${MAX_PHOTOS} ${noun}s here. Add more later on the product page.`);
    if (fitting.length && room > 0) set({ files: [...value.files, ...fitting.slice(0, room)] });
  };
  const removeFile = (file) => set({ files: value.files.filter((f) => f !== file) });
  const toggleReuse = (id) => set({ reuseIds: value.reuseIds.includes(id) ? value.reuseIds.filter((x) => x !== id) : [...value.reuseIds, id] });

  const packagingPlaceholder = "e.g. White squeeze tube with a matte black flip cap. Logo in dark green. Label reads: “Daily Barrier Cream”, “50 ml”.";
  const reuse = brandAssets?.length ? (
    <div className="csp-field">
      <span className="csp-label">Reuse images from your other products</span>
      <span className="csp-hint">Pick any that show this product too, or the logo. They&apos;re copied to this product.</span>
      <CsScrollArea className="csp-pv-reuse" viewportClassName="max-h-[228px]">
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
    <div className="csp-field">
      <span className="csp-label">{isApp ? "App screenshots" : "Packaging photos"} <span className="csp-pr-soft">(optional)</span></span>
      <span className="csp-hint">{isApp
        ? "Screenshots of your app. Static ads show them exactly as they are."
        : "A clear shot of the product or its pack, ideally on a plain background. Static ads reproduce it exactly."}</span>
      {value.files.length < MAX_PHOTOS && (
        <>
          {/* Hidden and opened from the button: a focusable off-screen input makes the scroll area around it jump. */}
          <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={addFiles} className="hidden" disabled={disabled} />
          <button type="button" className="csp-pr-drop is-dashed" disabled={disabled} onClick={() => photoInput.current?.click()}>
            <Upload aria-hidden="true" className={undefined} />
            <strong className={undefined}>{isApp ? "Choose screenshots" : "Choose photos"}</strong>
            <span>PNG, JPG or WebP, up to {MAX_PHOTOS}</span>
          </button>
        </>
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
      {photoError && <span className="csp-hint csp-pr-error">{photoError}</span>}
    </div>
  );

  const packaging = (
    <label className="csp-field">
      <span className="csp-label">Packaging description <span className="csp-pr-soft">(optional)</span></span>
      <span className="csp-hint">The pack in words: its colour, the cap, the logo colour and the exact lines printed on the label. Keeps the label text right.</span>
      <PaperTextarea minRows={3} maxHeight={180} value={value.packaging} maxLength={PACKAGING_MAX} disabled={disabled} onChange={(e) => set({ packaging: e.target.value })} placeholder={packagingPlaceholder} />
    </label>
  );

  return (
    <div className="csp-pr-setup">
      <section className="csp-pr-group">
        {photos}
        {reuse}
      </section>
      {!isApp && <section className="csp-pr-group">{packaging}</section>}
      <section className="csp-pr-group">
        <BrandFontUpload key={brandId} clientId={brandId} fontRoles={fontRoles} onRoleChange={(role, font) => setFontRoles((current) => ({ ...current, [role]: font }))} onPendingChange={(fontsPending) => { if (Boolean(value.fontsPending) !== fontsPending) set({ fontsPending }); }} />
        <span className="csp-hint">Optional. Fonts are shared by every product in this account.</span>
      </section>
    </div>
  );
}

ProductVisualsFields.propTypes = {
  brandId: PropTypes.string,
  productType: PropTypes.string,
  value: PropTypes.shape({ files: PropTypes.array, reuseIds: PropTypes.array, packaging: PropTypes.string }).isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
};
