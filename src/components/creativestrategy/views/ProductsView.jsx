// Products under the selected brand: a card grid + a create-product dialog,
// plus a single product editor containing context and brand guidelines. Meta
// ad account is inherited from the brand.
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { creativeApi } from "@/lib/creativeApi";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { ArrowLeft, ArrowRight, Box, Brain, Calendar, Check, ExternalLink, History, Image as ImageIcon, Loader2, Pencil, Plus, Route, Settings2, Trash2, Upload } from "../icons";
import PropTypes from "prop-types";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useJobRunner, useJobs } from "../JobsContext";
import AddProductForm, { SETUP_NOT_STARTED_TEXT, SETUP_STARTED_TEXT, addProductStepText, setupDoneTitle } from "../AddProductForm";
import { EmptyState, ErrorBanner, ModalScroll, ViewLoading } from "../ui";
import BrandingEditor, { PaperTextarea, ProductAssetsContext, SnippetRows, snippetRows } from "./BrandingEditor";
import RunBy from "../run-by";
import { AccountSetupDialog, goalSummary } from "../AccountSetup";
import { AdScopeControl } from "../AdScopeFields";
import { PaperEmpty, PaperSection, SectionNav } from "../paper/parts";
import "../paper/products.css";

const CONTEXT_LABELS = {
  features: "Features",
  benefits: "Benefits",
  pain_points: "Pain points",
  testimonials: "Testimonials",
  pricing: "Pricing",
  customer_avatars: "Customer avatars",
};
// Testimonials is a full-width card (with imported reviews and customer language), so pricing goes last.
const CONTEXT_ORDER = ["features", "benefits", "pain_points", "testimonials", "customer_avatars", "pricing"];
// Paper look: what each context box is for, and the editor's jump links.
const CONTEXT_HINTS = {
  features: "What the product is and does.",
  benefits: "What customers get out of it.",
  pain_points: "The problems it solves, in the customer's words.",
  testimonials: "Reviews and quotes worth reusing.",
  pricing: "Prices, bundles, offers and guarantees.",
  customer_avatars: "Who buys it and why.",
};
// Paper look: pain points and pricing share a row; the two long cards follow.
const PAPER_CONTEXT_ORDER = ["features", "benefits", "pain_points", "pricing", "testimonials", "customer_avatars"];
const EDIT_SECTIONS = [
  { id: "cs-pr-brand", label: "Brand guidelines" },
  { id: "cs-pr-context", label: "Product context" },
  { id: "cs-pr-packaging", label: "Packaging" },
  { id: "cs-pr-images", label: "Image library" },
];

// Paper product cards: one picture per product, from what it already has.
// A product photo first, then any other library image, then a logo.
const CARD_IMAGE_TYPES = ["hero_product", "lifestyle", "phone_mockup", "ui_screenshot", "illustration"];
const isWebUrl = (value) => /^https?:\/\//i.test(value || "");
function useCardImages(products, clientId, enabled) {
  const [images, setImages] = useState({}); // product id → { src, isLogo }
  const [loadedFor, setLoadedFor] = useState(null); // the product list the images were looked up for
  const ids = products.map((p) => p.id).join(",");
  useEffect(() => {
    if (!enabled || !clientId || !ids) return undefined;
    let live = true;
    (async () => {
      const lists = await Promise.all(products.map((p) => creativeApi.getAssets(p.id).then((r) => r.assets || []).catch(() => [])));
      const next = {};
      const bare = [];
      products.forEach((p, i) => {
        const assets = lists[i];
        const photo = CARD_IMAGE_TYPES.map((type) => assets.find((a) => a.assetType === type)).find(Boolean) || assets.find((a) => a.assetType !== "brand_mark");
        const mark = assets.find((a) => a.assetType === "brand_mark");
        if (photo) next[p.id] = { src: photo.imageUrl || photo.assetUrl, isLogo: false };
        else if (isWebUrl(p.productImageUrl)) next[p.id] = { src: p.productImageUrl, isLogo: false };
        else if (mark) next[p.id] = { src: mark.imageUrl || mark.assetUrl, isLogo: true };
        else bare.push(p.id);
      });
      // Last resort: the account's logo.
      if (bare.length) {
        const logo = await creativeApi.getBranding(clientId).then((r) => r.logoPreviewUrl || (isWebUrl(r.guidelines?.logoUrl) ? r.guidelines.logoUrl : null)).catch(() => null);
        if (logo) for (const id of bare) next[id] = { src: logo, isLogo: true };
      }
      if (live) { setImages(next); setLoadedFor(`${clientId}:${ids}`); }
    })();
    return () => { live = false; };
  }, [ids, clientId, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { images, pending: Boolean(enabled && clientId && ids) && loadedFor !== `${clientId}:${ids}` };
}

export default function ProductsView({ ctx }) {
  const {
    selectedBrandId,
    selectedProduct,
    products,
    productsLoading,
    selectedProductId,
    setSelectedProductId,
    reloadBrands,
    reloadProducts,
    goTo,
    renderHeaderActions,
  } = ctx;
  const [tab, setTab] = useState("products");
  // Job tracker → "View results" for website reading opens the product editor
  // (once its product is selected, which can lag an account switch).
  const openEditor = useRef(ctx.viewIntent === "edit-product");
  useEffect(() => {
    if (openEditor.current && selectedProductId) { openEditor.current = false; setTab("context"); }
  }, [selectedProductId]);
  const [setupOpen, setSetupOpen] = useState(false);
  const [err, setErr] = useState(null);
  const [adding, setAdding] = useState(false);
  // Set once a product is created: the dialog then explains where setup runs.
  const [created, setCreated] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { refreshHistory } = useJobs();
  const removeProduct = async () => {
    if (!selectedProductId) return;
    setErr(null);
    setDeleting(true);
    try {
      await creativeApi.deleteProduct(selectedProductId);
      setConfirmDelete(false);
      ctx.setUnsavedChanges?.("product-context", null);
      ctx.setUnsavedChanges?.("brand-guidelines", null);
      setSelectedProductId(null);
      setTab("products");
      refreshHistory();
      await reloadBrands();
      await reloadProducts();
    } catch (e) {
      setErr(e.message);
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };
  const saveProductScope = async (scope) => {
    await creativeApi.saveAdScope(selectedProductId, scope);
    await reloadProducts();
  };
  const selectAndGo = (productId, destination) => {
    setSelectedProductId(productId);
    goTo(destination);
  };
  const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US");
  };

  const { images: cardImages, pending: cardImagesPending } = useCardImages(products || [], selectedBrandId, tab === "products");
  const [shownImages, setShownImages] = useState({}); // src → true once the picture has loaded
  const [brokenImages, setBrokenImages] = useState({});
  // The account's source notes (saved by ingestion), for the short note under the product link.
  const [brandNotes, setBrandNotes] = useState(null);
  const sourceNote = brandNotes?.clientId === selectedBrandId ? String(brandNotes.sourceNotes || "").replace(/\s+/g, " ").trim() : "";
  const accountSetupTitle = goalSummary(ctx.selectedBrand) ? `Optimizing for ${goalSummary(ctx.selectedBrand)}` : "Optimization goal, HIPAA and brand notes for every product in this account";
  const createdText = created?.started ? SETUP_STARTED_TEXT : SETUP_NOT_STARTED_TEXT;
  const trackerNote = (
    <p>
      <strong>Follow along in the job tracker at the top right.</strong> Every step shows up there as it runs. When a step finishes, click <strong>View results</strong> on it to jump straight to what it made.
    </p>
  );
  const deleteText = <>It disappears from every tab and stops getting weekly updates. Any of its jobs that are still running or waiting are cancelled. Your account&apos;s analyzed ads stay, since other products share them.</>;
  const deleteLabel = <>{deleting && <Loader2 className="h-4 w-4 animate-spin" />}{deleting ? "Deleting…" : "Delete product"}</>;
  const backToList = () => { if (!ctx.confirmLeave || ctx.confirmLeave()) setTab("products"); };

  // Every way of opening the popup starts on the form. "Finish" closes it
  // without clearing `created` (so the done screen doesn't flash back to the
  // form while it fades out); without this reset the next "Add New Product"
  // opened on the previous product's "is being set up" screen.
  const openAdd = () => { setCreated(null); setErr(null); setAdding(true); };

  // The one button reads "Create Your First Product" while the selected account has none.
  const noProductsYet = Boolean(selectedBrandId) && !productsLoading && (products || []).length === 0;
  // Account setup is asked with an account's first product, so there is nothing to edit before one exists.
  const canEditSetup = Boolean(ctx.selectedBrand) && !productsLoading && (products || []).length > 0;
  // Shared by both looks: the "Add New Product" button and its popup.
  const addDialog = (
    <Dialog open={adding} onOpenChange={(open) => { if (open) openAdd(); else { setAdding(false); setErr(null); setCreated(null); } }}>
      <DialogTrigger asChild>
        <button className="cs-primary-button">
          <Plus className="h-5 w-5" /> {noProductsYet ? "Create Your First Product" : "Add New Product"}
        </button>
      </DialogTrigger>
      <DialogContent
        disableSlide
        overlayClassName="bg-black/40"
        className="csp-scope csp-dialog is-scroll csp-pr-dialog"
      >
        <ModalScroll>
        {created ? (
          (
            <>
              <DialogHeader className="csp-pr-dialog__head">
                <span className={`csp-pr-mark ${created.started ? "is-good" : ""}`} aria-hidden="true"><Check /></span>
                <DialogTitle>{setupDoneTitle(created)}</DialogTitle>
                <DialogDescription>{createdText}</DialogDescription>
              </DialogHeader>
              {created.started && (
                <div className="csp-pr-note">
                  <History aria-hidden="true" />
                  {trackerNote}
                </div>
              )}
              <button type="button" onClick={() => setAdding(false)} className="cs-primary-button cs-modal-submit w-full">Finish</button>
            </>
          )
        ) : <>
        <AddProductForm
          ctx={ctx}
          // The account is the form's first dropdown, starting on the one selected at the top of the page.
          initialBrandId={selectedBrandId || null}
          // Always end on the "it's running, we'll email you" screen.
          onCreated={setCreated}
          renderHeader={({ stepKey, step, stepCount, brand }) => {
            const { title, description } = addProductStepText(stepKey, brand);
            return (
              <DialogHeader className="csp-pr-dialog__head">
                {stepCount > 1 && <p className="csp-pr-step">Step {step} of {stepCount}</p>}
                <DialogTitle>{title}</DialogTitle>
                <DialogDescription>{description}</DialogDescription>
              </DialogHeader>
            );
          }}
        />
        </>}
        </ModalScroll>
      </DialogContent>
    </Dialog>
  );

  const deleteDialog = (
    <Dialog open={confirmDelete} onOpenChange={(open) => { if (!deleting) setConfirmDelete(open); }}>
      <DialogContent disableSlide overlayClassName="bg-black/40" className="csp-scope csp-dialog csp-pr-dialog is-narrow">
        <DialogHeader className="csp-pr-dialog__head">
          <span className="csp-pr-mark is-danger" aria-hidden="true"><Trash2 /></span>
          <DialogTitle>Delete {selectedProduct?.name || "this product"}?</DialogTitle>
          <DialogDescription>{deleteText}</DialogDescription>
        </DialogHeader>
        <div className="csp-pr-dialog__stack">
          <button type="button" onClick={removeProduct} disabled={deleting} className="cs-primary-button cs-modal-submit cs-danger-solid w-full">{deleteLabel}</button>
          <button type="button" onClick={() => setConfirmDelete(false)} disabled={deleting} className="csp-btn is-raised is-large">Keep it</button>
        </div>
      </DialogContent>
    </Dialog>
  );

  const tabsList = (
    <TabsList className="sr-only">
      <TabsTrigger value="products">Products</TabsTrigger>
      <TabsTrigger value="context">Context</TabsTrigger>
    </TabsList>
  );

  // Paper look: white product cards on the canvas, and the editor as titled sections.
  return (
    <Tabs value={tab} onValueChange={setTab} className="csp-pr">
      {tab === "products" && (
        renderHeaderActions(
          <>
            {canEditSetup && (
              <button type="button" onClick={() => setSetupOpen(true)} className="csp-btn is-raised csp-pr-headbtn" title={accountSetupTitle}>
                <Settings2 aria-hidden="true" /> Edit account setup
              </button>
            )}
            <AccountSetupDialog brand={ctx.selectedBrand} open={setupOpen} onOpenChange={setSetupOpen} onSaved={() => reloadBrands()} />
            {addDialog}
          </>
        )
      )}

      {tabsList}

      <TabsContent value="products" className="mt-0">
        {!adding && <ErrorBanner message={err} />}

        {!selectedBrandId ? (
          <EmptyState icon={Box} title="Select an account to view its products" hint="Choose an account above, or link one from the Summary tab." />
        ) : productsLoading ? (
          <ViewLoading label="Loading products…" />
        ) : products.length === 0 ? (
          <PaperEmpty
            icon={Box}
            title="No products yet"
            hint="Create your first product with the button at the top right, and we'll build its research, insights and creative strategy."
          />
        ) : (
          <>
            <p className="csp-pr-count">{products.length} product{products.length === 1 ? "" : "s"}{ctx.selectedBrand?.name ? ` in ${ctx.selectedBrand.name}` : ""}{goalSummary(ctx.selectedBrand) ? ` · optimizing for ${goalSummary(ctx.selectedBrand)}` : ""}</p>
            <div className={`csp-pr-grid ${cardImagesPending || products.some((p) => cardImages[p.id] && !brokenImages[cardImages[p.id].src]) ? "has-media" : ""}`}>
              {products.map((p) => {
                const active = selectedProductId === p.id;
                const image = cardImages[p.id] && !brokenImages[cardImages[p.id].src] ? cardImages[p.id] : null;
                return (
                  <article key={p.id} className={`csp-pr-card ${active ? "is-active" : ""} ${image || cardImagesPending ? "has-media" : ""}`}>
                    {/* A shimmer holds the picture's place until it is known and loaded. */}
                    {!image && cardImagesPending && <div className="csp-pr-card__media csp-skel" aria-hidden="true" />}
                    {image && (
                      <div className={`csp-pr-card__media ${image.isLogo ? "is-logo" : ""} ${shownImages[image.src] ? "" : "csp-skel"}`}>
                        <img src={image.src} alt="" className={shownImages[image.src] ? "is-shown" : ""}
                          onLoad={() => setShownImages((current) => ({ ...current, [image.src]: true }))}
                          onError={() => setBrokenImages((current) => ({ ...current, [image.src]: true }))} />
                      </div>
                    )}
                    <div className="csp-pr-card__body">
                      <header className="csp-pr-card__head">
                        <button type="button" onClick={() => setSelectedProductId(p.id)} aria-pressed={active} className="csp-pr-card__name" title={active ? "Selected product" : "Select this product"}>
                          <span>{p.name}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${p.name}`}
                          onClick={() => {
                            setSelectedProductId(p.id);
                            setTab("context");
                          }}
                          className="csp-btn is-raised is-small"
                        >
                          <Pencil aria-hidden="true" /> Edit
                        </button>
                      </header>
                      <div className="csp-pr-card__links">
                        <button type="button" onClick={() => selectAndGo(p.id, "intelligence")} className="csp-pr-go">
                          <Brain aria-hidden="true" /><span>View insights</span><ArrowRight aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => selectAndGo(p.id, "weekly")} className="csp-pr-go">
                          <Route aria-hidden="true" /><span>Weekly strategy</span><ArrowRight aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => selectAndGo(p.id, "generate")} className="csp-pr-go">
                          <ImageIcon aria-hidden="true" /><span>Generate static ads</span><ArrowRight aria-hidden="true" />
                        </button>
                      </div>
                      <p className="csp-pr-card__meta"><Calendar aria-hidden="true" /><span>Created {formatDate(p.createdAt || p.created_at)}{" "}<RunBy uid={p.createdBy || p.created_by || null} /></span></p>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </TabsContent>

      <TabsContent value="context" className="mt-0 csp-pr-edit">
        <div className="csp-pr-edit__head">
          <button type="button" onClick={backToList} className="csp-btn is-quiet is-small csp-pr-back">
            <ArrowLeft aria-hidden="true" /> All products
          </button>
          {selectedProduct && (
            <div className="csp-pr-edit__top">
            <div className="csp-card csp-pr-edit__info min-w-0">
              <h2 className="csp-pr-edit__name">{selectedProduct.name}</h2>
              {selectedProduct.url && (
                <a href={selectedProduct.url} target="_blank" rel="noreferrer" className="csp-pr-edit__url">
                  <span>{selectedProduct.url}</span><ExternalLink aria-hidden="true" />
                </a>
              )}
              {sourceNote && (
                <div className="csp-pr-edit__note">
                  <p>{sourceNote.length > 600 ? `${sourceNote.slice(0, 600)}…` : sourceNote}</p>
                  <button type="button" onClick={() => document.getElementById("cs-pr-source")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="csp-pr-edit__more">
                    Full source notes
                  </button>
                </div>
              )}
            </div>
            <aside id="cs-pr-ads" className="csp-card csp-pr-edit__scope">
              <h3>Ads for this product</h3>
              <p className="csp-hint">Say which of the account&apos;s ads belong to this product. It is applied to every run; run Analysis in Insights to rebuild with a new scope.</p>
              <AdScopeControl scope={selectedProduct} onSave={saveProductScope} />
            </aside>
            </div>
          )}
        </div>
        <div className="csp-toolbar">
          <SectionNav items={EDIT_SECTIONS} label="Product sections" />
        </div>
        <div className="csp-sections">
          {!adding && err && <ErrorBanner message={err} />}
          {/* Brand guidelines, then context and packaging, then the image library. */}
          <BrandingEditor clientId={selectedBrandId} productId={selectedProductId} productName={selectedProduct?.name} setUnsavedChanges={ctx.setUnsavedChanges} onGuidelines={setBrandNotes}>
            <ContextEditor
              productId={selectedProductId}
              clientId={selectedBrandId}
              productName={selectedProduct?.name}
              productUrl={selectedProduct?.url}
              renderHeaderActions={renderHeaderActions}
              setUnsavedChanges={ctx.setUnsavedChanges}
              onDelete={() => setConfirmDelete(true)}
            />
            {selectedProduct && <PackagingEditor key={selectedProduct.id} product={selectedProduct} onSaved={reloadProducts} />}
          </BrandingEditor>
        </div>
        {deleteDialog}
      </TabsContent>
    </Tabs>
  );
}

ProductsView.propTypes = { ctx: PropTypes.object.isRequired };

// Packaging photos in the Packaging section: the same "Hero product" images as the
// image library (and the Add product popup's pack photos). Uses the library's
// images when rendered inside BrandingEditor, else loads its own.
const PACK_PHOTO_TYPE = "hero_product";
const MAX_PACK_PHOTO_BYTES = 10 * 1024 * 1024;
const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

function PackPhotos({ productId }) {
  const shared = useContext(ProductAssetsContext);
  const [ownAssets, setOwnAssets] = useState([]);
  const loadOwn = useCallback(async () => {
    try { const r = await creativeApi.getAssets(productId); setOwnAssets(r.assets || []); } catch { /* non-fatal */ }
  }, [productId]);
  useEffect(() => { if (!shared) loadOwn(); }, [shared, loadOwn]);
  const assets = shared ? shared.assets : ownAssets;
  const reload = shared ? shared.loadAssets : loadOwn;
  const photos = assets.filter((asset) => asset.assetType === PACK_PHOTO_TYPE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const photoInput = useRef(null);

  const addFiles = async (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = "";
    setError(null);
    const images = chosen.filter((file) => file.type.startsWith("image/") && file.size <= MAX_PACK_PHOTO_BYTES);
    if (images.length < chosen.length) setError("Only PNG, JPG or WebP images under 10 MB can be added.");
    if (!images.length) return;
    setBusy(true);
    try {
      for (const file of images) await creativeApi.uploadAsset(productId, { dataBase64: await readFileAsDataUrl(file), assetType: PACK_PHOTO_TYPE });
    } catch (err) { setError(err.message); }
    finally { await reload(); setBusy(false); }
  };

  return (
    <div className="csp-field">
      <span className="csp-label">Packaging photos</span>
      <span className="csp-hint">
        A clear shot of the product or its pack, ideally on a plain background. Saved as Hero product in the image library; static ads reproduce it exactly.
      </span>
      <div className="csp-pv-grid">
        {photos.map((asset) => (
          <div key={asset.id} className="csp-pv-tile is-pack">
            <img src={asset.imageUrl || asset.assetUrl} alt={asset.description || "Pack photo"} loading="lazy" />
          </div>
        ))}
        <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={addFiles} className="hidden" disabled={busy} />
        <button type="button" className={cn("csp-pv-tile csp-pv-add", busy && "is-busy")} aria-label="Add packaging photos" disabled={busy} onClick={() => photoInput.current?.click()}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
          <span>{busy ? "Adding…" : "Add photos"}</span>
        </button>
      </div>
      {error && <span className="csp-hint csp-pr-error">{error}</span>}
    </div>
  );
}
PackPhotos.propTypes = { productId: PropTypes.string.isRequired };

// The pack in words. Static ads read it next to the product photo, so the pack
// colour and the exact label wording are spelled out instead of guessed.
function PackagingEditor({ product, onSaved }) {
  const saved = product.packagingDescription || "";
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { setDraft(saved); }, [saved]);
  const save = async () => {
    setSaving(true); setError(null);
    try { await creativeApi.savePackaging(product.id, draft); await onSaved(); }
    catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };
  const unchanged = draft.trim() === saved.trim();
  const packagingPlaceholder = "e.g. White squeeze tube with a matte black flip cap. Logo in dark green. Label reads: “Daily Barrier Cream”, “50 ml”.";
  return (
    <PaperSection id="cs-pr-packaging" title="Packaging description" card
      actions={<button type="button" onClick={save} disabled={saving || unchanged} className="csp-btn is-primary is-small">{saving ? "Saving…" : "Save"}</button>}
      description="Describe the pack in words: its colour, the cap, the logo colour and the exact lines printed on the label. Static ads use this with your product photo to keep the pack and its label text right.">
      <label className="csp-field">
        <span className="csp-label">What the pack looks like</span>
        <PaperTextarea minRows={4} maxHeight={240} value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} placeholder={packagingPlaceholder} />
      </label>
      <ErrorBanner message={error} />
      <div className="csp-pr-foot">
        <span className="csp-hint">{unchanged ? `${draft.length} of 2,000 characters` : "Unsaved changes"}</span>
      </div>
      <PackPhotos productId={product.id} />
    </PaperSection>
  );
}
PackagingEditor.propTypes = { product: PropTypes.object.isRequired, onSaved: PropTypes.func.isRequired };

// Context editor — per-category manual intel + "Run ingestion" (scrape the
// product URL to auto-fill).
function ContextEditor({ productId, clientId, productName, productUrl, renderHeaderActions, setUnsavedChanges, onDelete }) {
  const models = useRunModels(productId);
  const [intel, setIntel] = useState({});
  const [drafts, setDrafts] = useState({});
  const [savingType, setSavingType] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  // The product on screen, so a slow answer for one switched away from is dropped.
  const contextProduct = useRef(productId);
  contextProduct.current = productId;

  const load = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    try {
      const r = await creativeApi.getContext(productId);
      if (contextProduct.current !== productId) return;
      setIntel(r.intel || {});
      const d = {};
      for (const t of CONTEXT_ORDER) d[t] = r.intel?.[t]?.contentText || "";
      setDrafts(d);
    } catch (e) {
      if (contextProduct.current === productId) setErr(e.message);
    } finally {
      if (contextProduct.current === productId) setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  const { job: ingestJob, start: startIngest } = useJobRunner({ kind: "ingest_context", productId, onComplete: load });
  const anyDirty = CONTEXT_ORDER.some((t) => (drafts[t] ?? "") !== (intel[t]?.contentText || ""));
  useEffect(() => {
    setUnsavedChanges?.("product-context", anyDirty ? "You have unsaved product context edits. Leave without saving?" : null);
  }, [anyDirty, setUnsavedChanges]);
  useEffect(() => () => setUnsavedChanges?.("product-context", null), [setUnsavedChanges]);

  const save = async (type) => {
    setErr(null);
    setSavingType(type);
    try {
      await creativeApi.saveContext(productId, type, drafts[type]);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSavingType(null);
    }
  };
  const ingest = async () => {
    setErr(null);
    try {
      const { jobId } = await creativeApi.runIngest(productId, models.forRun(RUN_OPERATIONS.ingestion));
      startIngest(jobId);
      models.reset(RUN_OPERATIONS.ingestion);
    } catch (e) {
      setErr(e.message);
    }
  };

  const testimonialsCard = (
    <TestimonialsCard key="testimonials" productId={productId} clientId={clientId}
      text={drafts.testimonials ?? ""} savedText={intel.testimonials?.contentText || ""} edited={Boolean(intel.testimonials?.isHumanEdited)}
      onText={(value) => setDrafts((d) => ({ ...d, testimonials: value }))} onSaveText={() => save("testimonials")} setUnsavedChanges={setUnsavedChanges} />
  );
  const runButton = (
    <button
      type="button"
      onClick={ingest}
      disabled={!productId || !productUrl}
      className="cs-primary-button"
      title={productUrl ? "" : "Add a product URL first"}
    >
      {"Re-run ingestion"}
    </button>
  );
  const modelControls = <RunModelControls models={models} operations={RUN_OPERATIONS.ingestion} disabled={["queued", "running"].includes(ingestJob?.status)} />;

  return (
    <>
      {renderHeaderActions(
        <>
          {productId && (
            <button type="button" onClick={onDelete} className="csp-btn is-raised is-bad csp-pr-headbtn" title="Delete this product">
              <Trash2 aria-hidden="true" /> Delete product
            </button>
          )}
          {runButton}
        </>
      )}
      <PaperSection id="cs-pr-context" title="Product context"
        description={`What we know about ${productName || "this product"}. Re-run ingestion reads the product page again and fills these in, or edit each one by hand.`}>
        <ErrorBanner message={err} />
        {!productId ? (
          <EmptyState icon={Box} title="No product selected" hint="Select a product above to edit its context." />
        ) : loading ? (
          // The context cards' own grid with placeholder text until this product's context arrives.
          <div className="csp-pr-ctx" role="status" aria-busy="true" aria-label="Loading context">
            {PAPER_CONTEXT_ORDER.map((type) => (
              <section key={type} className={`csp-card csp-pr-ctx__card ${type === "customer_avatars" ? "is-large" : ""}`} aria-hidden="true">
                <header className="csp-pr-ctx__head">
                  <div className="min-w-0">
                    <h3>{CONTEXT_LABELS[type] || <span className="csp-skel" style={{ width: 140, height: 16 }} />}</h3>
                    {CONTEXT_HINTS[type] && <p className="csp-hint">{CONTEXT_HINTS[type]}</p>}
                  </div>
                </header>
                <div className="csp-pr-ctx__skel">
                  <span className="csp-skel" style={{ width: "100%", height: 12 }} />
                  <span className="csp-skel" style={{ width: "94%", height: 12 }} />
                  <span className="csp-skel" style={{ width: "70%", height: 12 }} />
                </div>
              </section>
            ))}
          </div>
        ) : (
          <>
            <div className="csp-pr-models">{modelControls}</div>
            <div className="csp-pr-ctx">
              {PAPER_CONTEXT_ORDER.map((type) => {
                if (type === "testimonials") return testimonialsCard;
                const dirty = drafts[type] !== (intel[type]?.contentText || "");
                const isLarge = type === "customer_avatars";
                return (
                  <section key={type} className={`csp-card csp-pr-ctx__card ${isLarge ? "is-large" : ""}`}>
                    <header className="csp-pr-ctx__head">
                      <div className="min-w-0">
                        <h3>
                          <label htmlFor={`cs-pr-ctx-${type}`}>{CONTEXT_LABELS[type]}</label>
                          {intel[type]?.isHumanEdited && <span className="csp-tag">Edited</span>}
                        </h3>
                        <p className="csp-hint">{CONTEXT_HINTS[type]}</p>
                      </div>
                      <button type="button" onClick={() => save(type)} disabled={savingType === type || !dirty} className="csp-btn is-primary is-small">
                        {savingType === type ? "Saving…" : "Save"}
                      </button>
                    </header>
                    <PaperTextarea
                      id={`cs-pr-ctx-${type}`}
                      fill
                      minRows={isLarge ? 8 : 6}
                      maxHeight={isLarge ? 420 : 300}
                      value={drafts[type] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [type]: e.target.value }))}
                      placeholder={`${CONTEXT_LABELS[type]} — bullet points, or re-run ingestion to auto-fill`}
                    />
                  </section>
                );
              })}
            </div>
          </>
        )}
      </PaperSection>
    </>
  );
}
ContextEditor.propTypes = {
  productId: PropTypes.string,
  clientId: PropTypes.string,
  productName: PropTypes.string,
  productUrl: PropTypes.string,
  renderHeaderActions: PropTypes.func.isRequired,
  setUnsavedChanges: PropTypes.func,
  onDelete: PropTypes.func,
};

// ── Customer reviews the brand imports (CSV export from a review app or app store)
// Parsed here, so only the useful columns are sent. Statics may quote these
// word for word with the reviewer's name and stars; review research reads them
// before anything it finds on the web.
const REVIEW_COLUMNS = {
  text: ["review text", "review content", "review body", "body", "content", "review", "text", "comment", "comments", "message", "description"],
  rating: ["star rating", "rating", "stars", "review score", "score", "review stars", "review rating"],
  author: ["reviewer name", "display name", "author", "reviewer", "name", "customer name", "nickname", "user name", "username"],
  title: ["review title", "title", "headline", "subject"],
  date: ["review date", "date", "created at", "review created (utc)", "review submit date and time", "submitted at", "published at"],
};
const squash = (h) => String(h || "").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
function pickColumns(headers) {
  const used = new Set();
  const out = {};
  for (const [field, names] of Object.entries(REVIEW_COLUMNS)) {
    const hit = names.map((n) => headers.find((h) => !used.has(h) && squash(h) === n)).find(Boolean);
    if (hit) { out[field] = hit; used.add(hit); }
  }
  return out;
}
const parseRating = (v) => {
  const s = String(v ?? "").trim();
  if (!s) return undefined;
  if (s.includes("★")) return (s.match(/★/g) || []).length;
  const n = parseFloat(s);
  return n >= 1 && n <= 5 ? Math.round(n) : undefined;
};
// Google Play exports are UTF-16; most review apps are UTF-8.
async function readCsvText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}


/** The product's imported reviews: summary (count, first 10), CSV import and removal. */
function useImportedReviews(productId) {
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(null); // import | remove
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  useEffect(() => {
    let live = true;
    setSummary(null); setError(null); setNote(null);
    if (productId) creativeApi.getReviews(productId).then((r) => { if (live) setSummary(r); }).catch(() => { /* non-fatal */ });
    return () => { live = false; };
  }, [productId]);

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("import"); setError(null); setNote(null);
    try {
      const Papa = (await import("papaparse")).default;
      const parsed = Papa.parse(await readCsvText(file), { header: true, skipEmptyLines: true });
      const columns = pickColumns(parsed.meta.fields || []);
      if (!columns.text) throw new Error(`No review text column found. Columns in this file: ${(parsed.meta.fields || []).slice(0, 12).join(", ") || "none"}.`);
      const reviews = parsed.data.map((row) => ({
        text: row[columns.text],
        rating: columns.rating ? parseRating(row[columns.rating]) : undefined,
        author: columns.author ? row[columns.author] : undefined,
        title: columns.title ? row[columns.title] : undefined,
        date: columns.date ? row[columns.date] : undefined,
      })).filter((r) => typeof r.text === "string" && r.text.trim());
      setSummary(await creativeApi.importReviews(productId, { reviews, fileName: file.name }));
      setNote(`Read “${columns.text}” as the review${columns.rating ? `, “${columns.rating}” as stars` : ""}${columns.author ? `, “${columns.author}” as the reviewer` : ""}${columns.title ? `, “${columns.title}” as the title` : ""}.`);
    } catch (err) { setError(err.message); } finally { setBusy(null); }
  };
  const remove = async () => {
    setBusy("remove"); setError(null); setNote(null);
    try { setSummary(await creativeApi.deleteReviews(productId)); } catch (err) { setError(err.message); } finally { setBusy(null); }
  };
  return { summary, busy, error, note, importFile, remove };
}

/**
 * Testimonials, imported reviews and customer language in one card.
 * Testimonials are this product's context; customer language is shared by the
 * brand's products; imported reviews (a review-app CSV) are what statics quote
 * word for word, with names and stars when the file has them.
 */
function TestimonialsCard({ productId, clientId, text, savedText, edited, onText, onSaveText, setUnsavedChanges }) {
  const reviews = useImportedReviews(productId);
  const [language, setLanguage] = useState([]);
  const [savedLanguage, setSavedLanguage] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const csvInput = useRef(null);

  useEffect(() => {
    let live = true;
    setLanguage([]); setSavedLanguage([]);
    if (clientId) creativeApi.getBranding(clientId).then((r) => {
      if (!live) return;
      const rows = snippetRows(r.guidelines?.reviewLanguageSnippets);
      setLanguage(rows); setSavedLanguage(rows);
    }).catch(() => { /* non-fatal */ });
    return () => { live = false; };
  }, [clientId]);

  const textDirty = text !== savedText;
  const languageDirty = JSON.stringify(language) !== JSON.stringify(savedLanguage);
  useEffect(() => {
    setUnsavedChanges?.("customer-language", languageDirty ? "You have unsaved customer language edits. Leave without saving?" : null);
  }, [languageDirty, setUnsavedChanges]);
  useEffect(() => () => setUnsavedChanges?.("customer-language", null), [setUnsavedChanges]);

  const save = async () => {
    setSaving(true); setError(null);
    try {
      if (textDirty) await onSaveText();
      if (languageDirty && clientId) {
        const r = await creativeApi.saveCustomerLanguage(clientId, language);
        const rows = snippetRows(r.reviewLanguageSnippets);
        setLanguage(rows); setSavedLanguage(rows);
      }
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  };

  const { summary, busy } = reviews;
  const count = summary?.count || 0;
  const shown = summary?.sample || [];
  const label = "csp-label";
  const importButton = (
    <>
      <input ref={csvInput} type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={reviews.importFile} className="hidden" disabled={Boolean(busy)} />
      <button type="button" onClick={() => csvInput.current?.click()} disabled={Boolean(busy)} className={`${"csp-btn is-raised is-small"} cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}
        title="A CSV export from Judge.me, Yotpo, Okendo, Loox, Stamped, Trustpilot or Google Play Console">
        {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {busy === "import" ? "Importing…" : count ? "Replace reviews CSV" : "Import reviews CSV"}
      </button>
    </>
  );
  const saveButton = (
    <button type="button" onClick={save} disabled={saving || (!textDirty && !languageDirty)} className="csp-btn is-primary is-small">
      {saving ? "Saving…" : "Save"}
    </button>
  );

  const body = (
    <>
      <PaperTextarea id="cs-pr-ctx-testimonials" minRows={6} maxHeight={360} value={text} onChange={(e) => onText(e.target.value)}
        placeholder="Testimonials — bullet points, or re-run ingestion to auto-fill" />

      <div className="space-y-2">
        <span className={label}>Imported reviews</span>
        {count > 0 ? (
          <>
            <p className="text-xs text-neutral-500">
              {count.toLocaleString()} reviews{summary.averageRating ? ` · ${summary.averageRating}★ average` : ""}{summary.withNames ? ` · ${summary.withNames.toLocaleString()} with reviewer names` : ""}
              {summary.fileName ? ` · from ${summary.fileName}` : ""}{summary.importedAt ? `, ${new Date(summary.importedAt).toLocaleDateString()}` : ""}.
              {" "}Statics quote these word for word. Run Research again to rebuild pain points and language from them.
            </p>
            <ul className="space-y-1.5">
              {shown.map((r, i) => (
                <li key={i} className="rounded-lg bg-neutral-50 px-3 py-2 text-xs leading-relaxed text-neutral-700">
                  “{r.text.length > 280 ? `${r.text.slice(0, 280)}…` : r.text}”
                  {r.author || r.rating ? <span className="text-neutral-500"> — {[r.author, r.rating ? `${r.rating}★` : ""].filter(Boolean).join(", ")}</span> : null}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              {count > shown.length && <span className="text-xs text-neutral-500">and {(count - shown.length).toLocaleString()} more</span>}
              <button type="button" onClick={reviews.remove} disabled={Boolean(busy)} className="csp-btn is-raised is-bad is-small">
                {busy === "remove" ? "Removing…" : "Remove imported reviews"}
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-neutral-500">None yet. Import your review app&apos;s CSV export (Judge.me, Yotpo, Okendo, Loox, Stamped, Trustpilot or Google Play). Without it, statics only use reviews found by research, which never include reviewer names.</p>
        )}
        {reviews.note && <p className="text-xs text-neutral-500">{reviews.note}</p>}
        <ErrorBanner message={reviews.error} />
      </div>

      <div className="space-y-2">
        <span className={label}>Customer language</span>
        <p className="text-xs text-neutral-500">Phrases and patterns customers use. Shared by every product of this brand.</p>
        <SnippetRows rows={language} onChange={setLanguage} />
      </div>
      <ErrorBanner message={error} />
    </>
  );

  return (
    <section className="csp-card csp-pr-ctx__card is-large">
      <header className="csp-pr-ctx__head">
        <div className="min-w-0">
          <h3>
            <label htmlFor="cs-pr-ctx-testimonials">Testimonials and customer language</label>
            {edited && <span className="csp-tag">Edited</span>}
          </h3>
          <p className="csp-hint">Reviews, quotes and the words customers use.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">{importButton}{saveButton}</div>
      </header>
      {body}
    </section>
  );
}
TestimonialsCard.propTypes = {
  productId: PropTypes.string,
  clientId: PropTypes.string,
  text: PropTypes.string.isRequired,
  savedText: PropTypes.string.isRequired,
  edited: PropTypes.bool,
  onText: PropTypes.func.isRequired,
  onSaveText: PropTypes.func.isRequired,
  setUnsavedChanges: PropTypes.func,
};
