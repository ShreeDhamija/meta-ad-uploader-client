// The product's images on the edit product page: the one place to add, tag and
// remove them (app screenshots for software, product and pack photos for the
// rest), and under them the few the static generator is using right now.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { creativeApi } from "@/lib/creativeApi";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorBanner } from "../ui";
import { Check, Globe, Link, Loader2, ScanSearch, Trash2, Upload } from "../icons";
import "../paper/products.css";

export const ASSET_TYPES = ["hero_product", "ui_screenshot", "phone_mockup", "illustration", "brand_mark", "lifestyle"];
const ASSET_LABELS = {
  hero_product: "Hero product", ui_screenshot: "UI screenshot", phone_mockup: "Phone mockup",
  illustration: "Illustration", brand_mark: "Logo", lifestyle: "Lifestyle", reference_ad: "Reference ad",
};
export const assetLabel = (type) => ASSET_LABELS[type] || String(type || "Image").replaceAll("_", " ");
// The label inside a sentence ("Saved as hero product"); "UI" keeps its capitals.
const labelInText = (type) => (type === "ui_screenshot" ? ASSET_LABELS[type] : assetLabel(type).toLowerCase());
/** What a new upload is tagged as: a screenshot for software, a product photo for everything else. */
export const defaultAssetType = (productType) => (productType === "saas" ? "ui_screenshot" : "hero_product");

const COPY = {
  saas: { title: "App screenshots", hint: "Screenshots of your app. These are shown in your ads exactly as they are.", drop: "Drop screenshots here, or click to choose them", none: "No screenshots yet. Add some below." },
  physical: { title: "Product images", hint: "Photos of your product and its packaging. Ads copy the product from these.", drop: "Drop photos here, or click to choose them", none: "No images yet. Add some below." },
  other: { title: "Product images", hint: "Images that show what you offer. Your ads are built from these.", drop: "Drop images here, or click to choose them", none: "No images yet. Add some below." },
};
/** The section's wording for a product type ("saas", "physical", anything else). */
export const imagesCopy = (productType) => COPY[productType] || COPY.other;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error("the file couldn't be read"));
  reader.readAsDataURL(file);
});

// `children` sit under the images (the packaging description, for a physical product).
export default function ProductImages({ productId, productType, assets, setAssets, loadAssets, children }) {
  const copy = imagesCopy(productType);
  const [newType, setNewType] = useState(() => defaultAssetType(productType));
  const [panel, setPanel] = useState(null); // "link" | "page": the other way to add that is open
  const [imageUrl, setImageUrl] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(null); // upload | link | scan | save | remove
  const [progress, setProgress] = useState(null); // { at, of } while files upload
  const [notice, setNotice] = useState(null);
  const [err, setErr] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef(null);
  const newLabel = labelInText(newType);

  const run = async (kind, fn) => {
    setErr(null); setNotice(null); setBusy(kind);
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(null); setProgress(null); }
  };
  // Several files at once, from the picker or dropped on the area, sent one after another.
  const uploadFiles = (files) => {
    if (!files.length || busy) return;
    const images = files.filter((file) => file.type.startsWith("image/") && file.size <= MAX_IMAGE_BYTES);
    const skipped = images.length < files.length ? "Only images under 10 MB can be added." : null;
    if (!images.length) { setNotice(null); setErr(skipped); return; }
    run("upload", async () => {
      const failed = [];
      for (const [index, file] of images.entries()) {
        setProgress({ at: index + 1, of: images.length });
        try { await creativeApi.uploadAsset(productId, { dataBase64: await readAsDataUrl(file), assetType: newType }); }
        catch (e) { failed.push(`${file.name} (${e.message})`); }
      }
      await loadAssets();
      const added = images.length - failed.length;
      if (added) setNotice(`Added ${plural(added, "image")} as ${newLabel}.`);
      const problems = [skipped, failed.length ? `Couldn't add ${failed.join(", ")}.` : null].filter(Boolean);
      if (problems.length) setErr(problems.join(" "));
    });
  };
  const onPickFiles = (e) => {
    const files = Array.from(e.target.files || []);
    // Cleared so the same files can be picked again.
    e.target.value = "";
    uploadFiles(files);
  };
  const onDropFiles = (e) => {
    e.preventDefault();
    setDragOver(false);
    uploadFiles(Array.from(e.dataTransfer?.files || []));
  };
  const addLink = () => {
    const url = imageUrl.trim();
    if (!url || busy) return;
    if (!/^https?:\/\//i.test(url)) { setNotice(null); setErr("Paste the full link to the image, starting with https://"); return; }
    run("link", async () => {
      await creativeApi.addAsset(productId, { assetUrl: url, assetType: newType });
      setImageUrl("");
      await loadAssets();
      setNotice(`Added as ${newLabel}.`);
    });
  };
  const scan = () => pageUrl.trim() && !busy && run("scan", async () => {
    setCandidates([]); setPicked(new Set());
    const r = await creativeApi.scrapeAssets(productId, pageUrl.trim());
    setCandidates(r.images || []);
    if (!(r.images || []).length) setNotice("No usable images found on that page.");
  });
  const clearCandidates = () => { setCandidates([]); setPicked(new Set()); };
  const saveScraped = () => picked.size && run("save", async () => {
    const r = await creativeApi.saveScrapedAssets(productId, [...picked], newType);
    // The answer is { saved, failed }: images that could not be fetched are in `failed`, ones the product already has in neither.
    const saved = typeof r?.saved === "number" ? r.saved : picked.size;
    const failed = r?.failed?.length || 0;
    clearCandidates();
    await loadAssets();
    if (saved) setNotice(`Saved ${plural(saved, "image")} as ${newLabel}.`);
    else if (!failed) setNotice("Those images are already saved.");
    if (failed) setErr(`Couldn't save ${plural(failed, "image")}. Try uploading ${failed === 1 ? "it" : "them"} instead.`);
  });
  const togglePick = (url) => setPicked((current) => {
    const next = new Set(current);
    if (next.has(url)) next.delete(url); else next.add(url);
    return next;
  });
  // One thing at a time: a delete in the middle of an upload would end the upload's "busy" early.
  const removeAsset = (id) => !busy && run("remove", async () => { await creativeApi.deleteAsset(productId, id); await loadAssets(); });
  // The tag changes at once and goes back if the save fails.
  const retag = (id, assetType) => setAssets((list) => list.map((asset) => (asset.id === id ? { ...asset, assetType } : asset)));
  const changeType = async (asset, assetType) => {
    if (assetType === asset.assetType) return;
    setErr(null);
    retag(asset.id, assetType);
    try { await creativeApi.updateAsset(productId, asset.id, { assetType }); }
    catch (e) { retag(asset.id, asset.assetType); setErr(`Couldn't change the image type: ${e.message}`); }
  };
  const onEnter = (action) => (e) => { if (e.key === "Enter") { e.preventDefault(); action(); } };

  const uploading = busy === "upload";
  const tiles = assets.map((asset) => {
    const label = assetLabel(asset.assetType);
    // A type outside the list (an older tag) still shows as the tile's current one.
    const types = ASSET_TYPES.includes(asset.assetType) ? ASSET_TYPES : [asset.assetType, ...ASSET_TYPES];
    return (
      <article key={asset.id} className="csp-pr-tile">
        <div className="csp-pr-tile__img">
          <img src={asset.imageUrl || asset.assetUrl} alt={asset.description || label} title={asset.description || undefined} loading="lazy" />
          {asset.source === "website" && <span className="csp-pr-tile__from">From website</span>}
          <button type="button" onClick={() => removeAsset(asset.id)} disabled={Boolean(busy)} aria-label="Remove image" title="Remove" className="csp-pr-tile__remove"><Trash2 aria-hidden="true" /></button>
        </div>
        <Select value={asset.assetType} onValueChange={(type) => changeType(asset, type)}>
          <SelectTrigger className="csp-pick is-sm csp-pr-tile__type" aria-label="Image type"><SelectValue /></SelectTrigger>
          <SelectContent className="cs-select-content bg-white">
            {types.map((type) => <SelectItem key={type} value={type}>{assetLabel(type)}</SelectItem>)}
          </SelectContent>
        </Select>
      </article>
    );
  });
  const candidateTiles = candidates.map((candidate) => {
    const on = picked.has(candidate.url);
    return (
      <button type="button" key={candidate.url} onClick={() => togglePick(candidate.url)} aria-pressed={on} className={`cs-brand-tile is-pickable ${on ? "is-picked" : ""}`}>
        <img src={candidate.url} alt={candidate.alt || "Image found on the page"} loading="lazy" />
        <span className="cs-brand-check">{on && <Check className="h-3 w-3" />}</span>
      </button>
    );
  });

  return (
    <section id="cs-pr-images" className="csp-card csp-pr-guide csp-pr-images csp-pr-imgs">
      <header className="csp-pr-guide__head">
        <div className="min-w-0"><h3>{copy.title}</h3><p className="csp-hint">{copy.hint}</p></div>
      </header>

      {assets.length === 0 ? <p className="csp-pr-none">{copy.none}</p> : (
        <>
          <div className="csp-pr-tiles">{tiles}</div>
          <p className="csp-hint">Hero product, UI screenshot, phone mockup and logo images are copied into ads exactly. Lifestyle and illustration images guide the style.</p>
        </>
      )}

      <div className="csp-pr-addimgs">
        {/* Hidden and opened from the button: a focusable off-screen input makes the page's scroll area jump. */}
        <input ref={fileInput} type="file" accept="image/*" multiple onChange={onPickFiles} className="hidden" disabled={Boolean(busy)} />
        {/* Never disabled, so a file dropped while something is saving is still caught here and not opened by the browser. */}
        <button type="button" aria-disabled={Boolean(busy)} className={`csp-pr-drop is-dashed ${busy ? "is-busy" : ""} ${dragOver ? "is-over" : ""}`}
          onClick={() => { if (!busy) fileInput.current?.click(); }}
          onDragOver={(e) => { e.preventDefault(); if (!busy) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDropFiles}>
          {uploading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
          <strong>{uploading && progress ? `Uploading ${progress.at} of ${progress.of}…` : copy.drop}</strong>
          <span>PNG, JPG or WebP, up to 10 MB each. Saved as {newLabel}.</span>
        </button>
        <div className="csp-pr-addimgs__row">
          <Select value={newType} onValueChange={setNewType}>
            <SelectTrigger className="csp-pick is-sm" aria-label="Tag new images as"><SelectValue /></SelectTrigger>
            <SelectContent className="cs-select-content bg-white">
              {ASSET_TYPES.map((type) => <SelectItem key={type} value={type}>Tag as: {assetLabel(type)}</SelectItem>)}
            </SelectContent>
          </Select>
          <button type="button" aria-expanded={panel === "link"} onClick={() => setPanel(panel === "link" ? null : "link")} className={`csp-btn is-quiet is-small ${panel === "link" ? "is-on" : ""}`}>
            <Link aria-hidden="true" /> Paste an image link
          </button>
          <button type="button" aria-expanded={panel === "page"} onClick={() => setPanel(panel === "page" ? null : "page")} className={`csp-btn is-quiet is-small ${panel === "page" ? "is-on" : ""}`}>
            <Globe aria-hidden="true" /> Find images on a page
          </button>
        </div>
        {panel === "link" && (
          <div className="csp-pr-addimgs__line">
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} onKeyDown={onEnter(addLink)} placeholder="https://your-store.com/image.png" aria-label="Image link" className="csp-input" />
            <button type="button" onClick={addLink} disabled={!imageUrl.trim() || Boolean(busy)} className="csp-btn is-outline">
              {busy === "link" && <Loader2 className="animate-spin" aria-hidden="true" />}{busy === "link" ? "Adding…" : "Add image"}
            </button>
          </div>
        )}
        {panel === "page" && (
          <div className="csp-pr-addimgs__line">
            <input value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} onKeyDown={onEnter(scan)} placeholder="https://your-store.com/product" aria-label="Page to look for images on" className="csp-input" />
            <button type="button" onClick={scan} disabled={!pageUrl.trim() || Boolean(busy)} className="csp-btn is-outline">
              {busy === "scan" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ScanSearch aria-hidden="true" />}{busy === "scan" ? "Looking…" : "Find images"}
            </button>
          </div>
        )}
        {notice && <p className="csp-pr-notice" role="status">{notice}</p>}
        <ErrorBanner message={err} />
        {candidates.length > 0 && (
          <div className="csp-pr-found">
            <div className="csp-pr-found__bar">
              <span className="csp-muted">{candidates.length} found · {picked.size} selected. Pick the ones to keep.</span>
              <div className="csp-pr-found__actions">
                <button type="button" onClick={clearCandidates} className="csp-btn is-quiet is-small">Cancel</button>
                <button type="button" onClick={saveScraped} disabled={picked.size === 0 || Boolean(busy)} className="cs-primary-button !h-9 !min-h-9 !rounded-[13px] !px-4 !text-[12.5px]">
                  {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}Save {picked.size || ""} selected
                </button>
              </div>
            </div>
            <div className="cs-brand-masonry is-dense">{candidateTiles}</div>
          </div>
        )}
      </div>

      {children}
      <UsedInAds productId={productId} assets={assets} />
    </section>
  );
}
ProductImages.propTypes = {
  productId: PropTypes.string.isRequired, productType: PropTypes.string, assets: PropTypes.array.isRequired,
  setAssets: PropTypes.func.isRequired, loadAssets: PropTypes.func.isRequired, children: PropTypes.node,
};

// ── Used to make your ads ────────────────────────────────────────────────────
// Read only. The same rules as Visual inspiration (opened from Generate's
// "Start new static" popup): the saved picks (minus images deleted since),
// else the first few of each.
const DEFAULT_EXAMPLES = 3;
const MAX_EXAMPLES = 6;
const MAX_PRODUCT_IMAGES = 4;
const pickedFrom = (ids, items, limit) => [...new Set(Array.isArray(ids) ? ids : [])].map((id) => items.find((item) => item.id === id)).filter(Boolean).slice(0, limit);

function UsedInAds({ productId, assets }) {
  const [found, setFound] = useState(null); // { examples, picks }; stays null when it can't be loaded
  useEffect(() => {
    let live = true;
    setFound(null);
    Promise.all([creativeApi.getVisualSources(productId), creativeApi.getVisualPicks(productId)])
      .then(([sources, stored]) => { if (live) setFound({ examples: sources?.examples || [], picks: stored?.picks || null }); })
      .catch(() => { /* Shown only when it loads. */ });
    return () => { live = false; };
  }, [productId]);
  if (!found) return null;

  const { examples, picks } = found;
  const images = assets.filter((asset) => asset.assetType !== "reference_ad" && asset.imageUrl);
  let usedExamples = examples.slice(0, DEFAULT_EXAMPLES);
  let usedImages = images.slice(0, MAX_PRODUCT_IMAGES);
  if (picks) {
    usedExamples = pickedFrom(picks.brandExampleAdIds, examples, MAX_EXAMPLES);
    usedImages = pickedFrom(picks.productAssetIds, images, MAX_PRODUCT_IMAGES);
    // Generate also takes product images added after the picks were saved, while there is room.
    const savedAt = Date.parse(picks.updatedAt);
    const added = Number.isFinite(savedAt) ? images.filter((image) => !usedImages.includes(image) && Date.parse(image.createdAt) > savedAt) : [];
    usedImages = [...usedImages, ...added].slice(0, MAX_PRODUCT_IMAGES);
  }
  const rows = [["Brand examples", usedExamples], ["Product images", usedImages]].filter(([, items]) => items.length);
  return (
    <div className="csp-pr-used">
      <h4 className="csp-subhead">Used to make your ads</h4>
      {rows.length === 0 ? <p className="csp-hint">No images are used yet.</p> : rows.map(([label, items]) => (
        <div key={label} className="csp-pr-used__row">
          <span className="csp-hint">{label}</span>
          <div className="csp-pr-used__thumbs">
            {items.map((item) => <img key={item.id} src={item.imageUrl} alt={item.name || item.description || label} loading="lazy" />)}
          </div>
        </div>
      ))}
      <p className="csp-hint">{!picks && rows.length > 0 ? "Nothing is picked yet, so these are the defaults. " : ""}{'To change these, open Generate, press "Start new static", then "Visual inspiration".'}</p>
    </div>
  );
}
UsedInAds.propTypes = { productId: PropTypes.string.isRequired, assets: PropTypes.array.isRequired };
