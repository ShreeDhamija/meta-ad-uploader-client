import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { creativeApi } from "@/lib/creativeApi";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import RunModelControls from "../RunModelControls";
import { useRunModels } from "../useRunModels";
import { RUN_OPERATIONS } from "../run-model-operations";
import { useJobRunner } from "../JobsContext";
import TextareaAutosize from "react-textarea-autosize";
import { CsScrollArea, ViewLoading, ErrorBanner, EmptyState } from "../ui";
import { usePaperLook } from "../theme";
import { PaperEmpty, PaperSection } from "../paper/parts";
import "../paper/products.css";
import {
  Box, Check, Globe, Image as ImageIcon, Link, Loader2, Lock, MessageSquareText, Palette,
  Pencil, Plus, ScanSearch, ShieldCheck, Sparkles, Trash2, Type, Upload,
} from "../icons";

const EMPTY = {
  primaryColors: [], secondaryColors: [], accentColors: [], fonts: [],
  logoUrl: "", logoUsageRules: "", toneOfVoice: "", writingStyle: "",
  bannedWords: [], preferredVocabulary: [], copyDocText: "",
  complianceNotes: "", complianceProhibitedPhrases: [],
};
const ASSET_TYPES = ["hero_product", "ui_screenshot", "phone_mockup", "illustration", "brand_mark", "lifestyle"];
const ASSET_LABELS = {
  hero_product: "Hero product", ui_screenshot: "UI screenshot", phone_mockup: "Phone mockup",
  illustration: "Illustration", brand_mark: "Logo", lifestyle: "Lifestyle", reference_ad: "Reference ad",
};
// The ad generator must reproduce these exactly; the rest are style references.
const LOCKED_TYPES = new Set(["hero_product", "ui_screenshot", "phone_mockup", "brand_mark"]);
const assetLabel = (type) => ASSET_LABELS[type] || String(type || "Image").replaceAll("_", " ");
const UNSAVED_MESSAGE = "You have unsaved brand guideline changes. Leave without saving?";
// Shows a logo's transparent areas, so a white logo is still visible.
const CHECKERBOARD = { background: "repeating-conic-gradient(#f1f1f1 0% 25%, #fff 0% 50%) 0 0 / 16px 16px" };

const colorRows = (value) => (Array.isArray(value) ? value : []).map((row) => {
  if (typeof row === "string") return { hex: row, name: "", usage: "" };
  return { hex: row?.hex || row?.hex_code || row?.color || "", name: row?.name || "", usage: row?.usage || "" };
});
const fontRows = (value) => (Array.isArray(value) ? value : []).map((row) => {
  if (typeof row === "string") return { family: row, weight: "", usage: "" };
  return { family: row?.family || row?.font_family || row?.name || "", weight: row?.weight || "", usage: row?.usage || "" };
});
export const snippetRows = (value) => (Array.isArray(value) ? value : []).map((row) => {
  if (typeof row === "string") return { quote: row, source: "" };
  return { quote: row?.quote || row?.text || row?.snippet || "", source: row?.source || row?.context || "" };
});

// Paper look: a multi-line field that grows with its text up to a cap, then
// scrolls inside the shadcn scroll area (no native scrollbar, no resize handle).
export function PaperTextarea({ minRows = 4, maxHeight = 280, fill = false, ...props }) {
  const input = useRef(null);
  // A click on the empty part of the box still lands in the field.
  const focusInput = (e) => {
    if (e.target === input.current || !e.target.closest?.("[data-radix-scroll-area-viewport]")) return;
    e.preventDefault();
    input.current?.focus();
  };
  return (
    <CsScrollArea className={`csp-pr-area ${fill ? "is-fill" : ""}`} viewportClassName="csp-pr-area__view" style={{ "--csp-pr-area-max": `${maxHeight}px` }} onMouseDown={focusInput}>
      <TextareaAutosize ref={input} minRows={minRows} className="csp-pr-area__input" {...props} />
    </CsScrollArea>
  );
}
PaperTextarea.propTypes = { minRows: PropTypes.number, maxHeight: PropTypes.number, fill: PropTypes.bool };

// A guideline text box: the scroll-area field in the paper look, a plain textarea in classic.
function GuideArea({ rows = 4, maxHeight, classicClassName = "cs-brand-input", ...props }) {
  const paper = usePaperLook();
  if (paper) return <PaperTextarea minRows={rows} maxHeight={maxHeight} {...props} />;
  return <textarea rows={rows} className={classicClassName} {...props} />;
}
GuideArea.propTypes = { rows: PropTypes.number, maxHeight: PropTypes.number, classicClassName: PropTypes.string };

const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

// `children` (paper look) sit between the guidelines and the image library.
// `onGuidelines` hears the saved source notes, for the note under the product link.
export default function BrandingEditor({ clientId, productId, productName, setUnsavedChanges, onGuidelines, children }) {
  const models = useRunModels(productId);
  const [g, setG] = useState(EMPTY);
  const [loadedGuidelines, setLoadedGuidelines] = useState(EMPTY);
  const [refreshPending, setRefreshPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [isHumanEdited, setIsHumanEdited] = useState(false);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  // Viewable URLs for uploaded logos (stored as keys), by key.
  const [logoPreviews, setLogoPreviews] = useState({});
  const [logoBusy, setLogoBusy] = useState(false);
  const [brokenLogo, setBrokenLogo] = useState(null); // the src that failed to load
  // Brand font: { name, hasFile, specimenPreviewUrl }. Saved on upload, not with the guidelines.
  const [font, setFont] = useState(null);
  const paper = usePaperLook();
  const tellParent = useRef(onGuidelines);
  tellParent.current = onGuidelines;
  // The product's images: the library below edits them, the top card shows a few.
  const [assets, setAssets] = useState([]);
  const loadAssets = useCallback(async () => {
    if (!productId) { setAssets([]); return; }
    try { const r = await creativeApi.getAssets(productId); setAssets(r.assets || []); } catch { /* non-fatal */ }
  }, [productId]);
  useEffect(() => { loadAssets(); }, [loadAssets]);

  const load = useCallback(async () => {
    if (!clientId) { setG(EMPTY); setLoadedGuidelines(EMPTY); setLoading(false); return; }
    setLoading(true);
    setErr(null);
    try {
      const r = await creativeApi.getBranding(clientId);
      const gd = r.guidelines || {};
      const next = {
        primaryColors: colorRows(gd.primaryColors), secondaryColors: colorRows(gd.secondaryColors), accentColors: colorRows(gd.accentColors),
        fonts: fontRows(gd.fonts), logoUrl: gd.logoUrl || "", logoUsageRules: gd.logoUsageRules || "",
        toneOfVoice: gd.toneOfVoice || "", writingStyle: gd.writingStyle || "",
        bannedWords: gd.bannedWords || [], preferredVocabulary: gd.preferredVocabulary || [],
        copyDocText: gd.copyDocText || "",
        complianceNotes: gd.complianceNotes || "", complianceProhibitedPhrases: gd.complianceProhibitedPhrases || [],
      };
      setFont(r.font || null);
      if (gd.logoUrl && r.logoPreviewUrl) setLogoPreviews((current) => ({ ...current, [gd.logoUrl]: r.logoPreviewUrl }));
      setG(next);
      setLoadedGuidelines(next);
      tellParent.current?.({ clientId, sourceNotes: next.copyDocText });
      setRefreshPending(false);
      setIsHumanEdited(Boolean(gd.isHumanEdited));
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  }, [clientId]);

  useEffect(() => { load(); }, [load]);

  const dirty = JSON.stringify(g) !== JSON.stringify(loadedGuidelines);
  useJobRunner({
    kind: "ingest_context", productId, enabled: Boolean(clientId && productId),
    onComplete: () => setRefreshPending(true),
  });
  useEffect(() => {
    // Both automatic setup and Run Ingestion save account-level guidelines.
    // Refresh on completion, but never replace the user's unsaved draft.
    if (refreshPending && !dirty && !saving) load();
  }, [refreshPending, dirty, saving, load]);

  // Leaving the tab, switching account/product or closing the page asks first.
  useEffect(() => {
    setUnsavedChanges?.("brand-guidelines", dirty ? UNSAVED_MESSAGE : null);
  }, [dirty, setUnsavedChanges]);
  useEffect(() => () => setUnsavedChanges?.("brand-guidelines", null), [setUnsavedChanges]);
  useEffect(() => {
    if (!justSaved) return undefined;
    const t = setTimeout(() => setJustSaved(false), 2400);
    return () => clearTimeout(t);
  }, [justSaved]);

  const noAccount = <EmptyState icon={Box} title="No account selected" hint="Select an account first." />;
  const loadingView = <ViewLoading label="Loading brand guidelines…" />;
  // Paper keeps its sections (and `children`) mounted while this loads.
  if (!paper && !clientId) return noAccount;
  if (!paper && loading) return loadingView;

  const save = async () => {
    setErr(null); setSaving(true);
    try {
      await creativeApi.saveBranding({ clientId, ...g });
      setIsHumanEdited(true);
      setLoadedGuidelines(g);
      tellParent.current?.({ clientId, sourceNotes: g.copyDocText });
      setJustSaved(true);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };
  const set = (key) => (value) => setG((current) => ({ ...current, [key]: value }));
  // Paper: each card has its own Save, top right. It is on when that card's fields changed.
  const cardSave = (keys) => {
    if (!paper) return null;
    const changed = keys.some((key) => JSON.stringify(g[key]) !== JSON.stringify(loadedGuidelines[key]));
    return (
      <button type="button" onClick={save} disabled={saving || !changed} className="csp-btn is-primary is-small">
        {saving && changed ? "Saving…" : "Save"}
      </button>
    );
  };
  const text = (key) => (e) => set(key)(e.target.value);
  // Logo: a scraped/pasted URL shows as is; an uploaded file is a storage key
  // with a signed preview. Saved with the rest of the guidelines.
  const logoIsUpload = g.logoUrl.startsWith("brand-logos/");
  const logoSrc = logoIsUpload ? logoPreviews[g.logoUrl] || null : /^https?:\/\//i.test(g.logoUrl) ? g.logoUrl : null;
  const uploadLogo = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setErr("Choose an image file for the logo (PNG, SVG, JPG or WebP)."); return; }
    if (file.size > 5 * 1024 * 1024) { setErr("The logo must be under 5 MB."); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      setLogoBusy(true); setErr(null);
      try {
        const r = await creativeApi.uploadBrandLogo(clientId, reader.result);
        setLogoPreviews((current) => ({ ...current, [r.logoUrl]: r.logoPreviewUrl }));
        set("logoUrl")(r.logoUrl);
      } catch (error) { setErr(error.message); } finally { setLogoBusy(false); }
    };
    reader.readAsDataURL(file);
  };
  // The same fields in both looks; only the classes differ.
  const reviewNote = isHumanEdited ? "Manually reviewed. Future ingestion keeps your edits." : "Auto-detected from the product page. Review and refine anything the site didn't show clearly.";
  const refreshNote = refreshPending && dirty
    ? <>Ingestion finished. Save your edits to keep them, or <button type="button" onClick={load} disabled={saving} className="underline">load the latest guidelines</button>.</>
    : null;
  const logoImage = logoSrc && brokenLogo !== logoSrc
    ? <img src={logoSrc} alt="Brand logo" className="max-h-full max-w-full object-contain p-2" onError={() => setBrokenLogo(logoSrc)} />
    : <span className="px-2 text-center text-xs text-neutral-500">{logoSrc ? "This logo can't be loaded. Upload the file instead." : "No logo yet"}</span>;
  const logoButtons = (
    <>
      <label className={`${paper ? "csp-btn is-raised" : "cs-brand-secondary is-small"} cursor-pointer ${logoBusy ? "pointer-events-none opacity-60" : ""}`}>
        {logoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {logoBusy ? "Uploading…" : g.logoUrl ? "Replace logo" : "Upload logo"}
        <input type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={uploadLogo} className="sr-only" disabled={logoBusy} />
      </label>
      {g.logoUrl && (
        <button type="button" onClick={() => set("logoUrl")("")} className={paper ? "csp-btn is-quiet is-small" : "cs-brand-secondary is-small"}>
          Remove
        </button>
      )}
    </>
  );
  const logoHint = "A transparent PNG or SVG works best. A product with its own Logo image in the image library below uses that instead.";
  const logoFields = (
    <>
      <Field label="Logo URL"><div className="relative"><Link className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input value={logoIsUpload ? "" : g.logoUrl} onChange={text("logoUrl")} placeholder={logoIsUpload ? "Uploaded file (paste a URL to replace it)" : "https://…"} className={paper ? "csp-input" : "cs-brand-input"} style={{ paddingLeft: 38 }} /></div></Field>
      <Field label="Usage rules"><GuideArea rows={6} value={g.logoUsageRules} onChange={text("logoUsageRules")} placeholder="Minimum clear space, approved backgrounds, placement…" classicClassName="cs-brand-input min-h-[150px]" /></Field>
    </>
  );
  // Paper look: the brand at a glance. Logo, the palette as big swatches and a few of the product's images.
  const pictures = assets.filter((asset) => asset.assetType !== "brand_mark");
  const brandTop = (
    <section className="csp-card csp-pr-brandtop">
      <header className="csp-pr-ctx__head csp-pr-brandtop__head">
        <div className="min-w-0">
          <h3>Logo and colors</h3>
          <p className="csp-hint">The mark and palette every ad uses. Hover a color to edit or remove it.</p>
        </div>
        {cardSave(["primaryColors", "secondaryColors", "accentColors", "logoUrl", "logoUsageRules"])}
      </header>
      <div className="csp-pr-brandtop__logo">
        <h3 className="csp-subhead">Logo</h3>
        <div className="csp-pr-logo" style={CHECKERBOARD}>{logoImage}</div>
        <div className="csp-pr-brandtop__buttons">{logoButtons}</div>
        <p className="csp-hint">{logoHint}</p>
        {logoFields}
      </div>
      <div className="csp-pr-brandtop__main">
        <div>
          <h3 className="csp-subhead">Palette</h3>
          <PaletteEditor guidelines={g} set={set} />
        </div>
        <div>
          <div className="csp-pr-brandtop__row">
            <h3 className="csp-subhead">Product and website images</h3>
            {pictures.length > 0 && <button type="button" onClick={() => jumpTo("cs-pr-images")} className="csp-btn is-quiet is-small">See all {assets.length}</button>}
          </div>
          {pictures.length === 0 ? <p className="csp-pr-none">None yet. Import them from the product page in the image library below.</p> : (
            <div className="csp-pr-shots">
              {pictures.slice(0, 6).map((asset) => (
                <img key={asset.id} src={asset.imageUrl || asset.assetUrl} alt={asset.description || assetLabel(asset.assetType)} title={assetLabel(asset.assetType)} loading="lazy" />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
  const cards = (
    <>
      {/* Paper edits the palette in the card at the top. */}
      {!paper && (
        <GuidelineCard icon={Palette} title="Color system" description="Detected palette, each color's role and where to use it." className="xl:col-span-2">
          <div className="grid gap-3 xl:grid-cols-3">
            <ColorRows label="Primary" hint="Core brand and high-recognition areas" rows={g.primaryColors} onChange={set("primaryColors")} />
            <ColorRows label="Secondary" hint="Supporting surfaces and variation" rows={g.secondaryColors} onChange={set("secondaryColors")} />
            <ColorRows label="Accent" hint="CTAs, highlights and emphasis" rows={g.accentColors} onChange={set("accentColors")} />
          </div>
        </GuidelineCard>
      )}

      <GuidelineCard icon={Type} title="Typography" description="Font families, weights and where each should appear." action={cardSave(["fonts"])}>
        <FontRows rows={g.fonts} onChange={set("fonts")} />
        <BrandFontUpload clientId={clientId} font={font} onChange={setFont} />
      </GuidelineCard>

      <GuidelineCard icon={MessageSquareText} title="Tone of voice" description="How the brand sounds and how its copy is built." action={cardSave(["toneOfVoice", "writingStyle"])}>
        <Field label="Voice characteristics"><GuideArea rows={4} value={g.toneOfVoice} onChange={text("toneOfVoice")} placeholder="Confident, candid, expert without being clinical…" /></Field>
        <Field label="Writing style"><GuideArea rows={4} value={g.writingStyle} onChange={text("writingStyle")} placeholder="Short sentences, concrete claims, conversational second person…" /></Field>
      </GuidelineCard>

      <GuidelineCard icon={ShieldCheck} title="Copy guardrails" description="Vocabulary the generators should prefer or avoid." action={cardSave(["preferredVocabulary", "bannedWords"])}>
        <TagsField label="Preferred vocabulary" placeholder="clinically tested, everyday confidence, built to last" values={g.preferredVocabulary} onChange={set("preferredVocabulary")} />
        <TagsField label="Banned words and phrases" placeholder="miracle, guaranteed, cheap" values={g.bannedWords} onChange={set("bannedWords")} />
      </GuidelineCard>

      <GuidelineCard icon={ShieldCheck} title="Compliance (regulated brands)" description="Optional. Claim limits every copy and image generator must follow." action={cardSave(["complianceNotes", "complianceProhibitedPhrases"])}>
        <Field label="What the brand may and may not claim"><GuideArea rows={4} value={g.complianceNotes} onChange={text("complianceNotes")} placeholder="Can say clinically studied. Cannot claim it cures, treats or is FDA approved…" /></Field>
        <TagsField label="Hard-blocked phrases" placeholder="cure, guaranteed results, FDA approved" values={g.complianceProhibitedPhrases} onChange={set("complianceProhibitedPhrases")} />
      </GuidelineCard>

      {!paper && (
        <GuidelineCard icon={ImageIcon} title="Logo" description="The mark every static ad uses. Check it's the right one; upload your own if the scraped one is wrong.">
          <div className="flex items-center gap-4">
            <div className="cs-logo-checker flex h-24 w-40 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-200" style={CHECKERBOARD}>
              {logoImage}
            </div>
            <div className="flex min-w-0 flex-col gap-2">{logoButtons}</div>
          </div>
          <p className="text-xs leading-relaxed text-neutral-500">{logoHint}</p>
          {logoFields}
        </GuidelineCard>
      )}

      <GuidelineCard id="cs-pr-source" icon={ScanSearch} title="Source notes" description="A long-form brand bible or reference copy used as extra context." className="xl:col-span-2" action={cardSave(["copyDocText"])}>
        <GuideArea rows={6} maxHeight={360} value={g.copyDocText} onChange={text("copyDocText")} placeholder="Paste supporting brand guidance or reference copy here…" aria-label={paper ? "Source notes" : undefined} />
      </GuidelineCard>
    </>
  );
  const saveBar = !paper && (dirty || saving || justSaved) && (
    <div className={paper ? "cs-floating-save csp-pr-savebar" : "cs-floating-save"} role="status" aria-live="polite">
      {justSaved && !dirty ? (
        <span className="cs-floating-save__text is-saved"><Check className="h-4 w-4" />Brand guidelines saved</span>
      ) : (
        <>
          <span className="cs-floating-save__text"><i aria-hidden="true" />Unsaved brand guideline changes</span>
          <button type="button" onClick={() => setG(loadedGuidelines)} disabled={saving} className={paper ? "csp-btn is-raised" : "cs-brand-secondary is-small"}>Discard</button>
          <button type="button" onClick={save} disabled={saving} className="cs-primary-button !h-10 !min-h-10 !rounded-[14px] !px-4 !text-[13px]">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? "Saving…" : "Save guidelines"}
          </button>
        </>
      )}
    </div>
  );

  // Paper look: two titled sections on the canvas, one white card per topic.
  if (paper) {
    return (
      <>
        <PaperSection id="cs-pr-brand" title="Brand guidelines" description={clientId && !loading ? reviewNote : undefined}
          actions={justSaved && !dirty ? <span className="csp-pr-saved"><Check aria-hidden="true" />Saved</span>
            : dirty ? <button type="button" onClick={() => setG(loadedGuidelines)} disabled={saving} className="csp-btn is-quiet is-small">Discard changes</button> : null}>
          {!clientId ? noAccount : loading ? loadingView : (
            <>
              {refreshNote && <p className="csp-banner is-info">{refreshNote}</p>}
              {brandTop}
              <div className="csp-pr-guides">{cards}</div>
              <ErrorBanner message={err} />
            </>
          )}
        </PaperSection>
        {children}
        <ProductImageLibrary productId={productId} productName={productName} models={models} assets={assets} loadAssets={loadAssets} />
        {saveBar}
      </>
    );
  }

  return (
    <div className="space-y-7">
      <section className="space-y-4">
        <div>
          <h2 className="cs-brand-section-title"><Sparkles className="h-[18px] w-[18px] text-orange-500" />Brand guidelines</h2>
          <p className="cs-brand-section-hint">
            {reviewNote}
          </p>
          {refreshNote && <p className="mt-2 text-xs text-amber-700">{refreshNote}</p>}
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          {cards}
        </div>
        <ErrorBanner message={err} />
      </section>

      <ProductImageLibrary productId={productId} productName={productName} models={models} assets={assets} loadAssets={loadAssets} />

      {saveBar}
    </div>
  );
}
BrandingEditor.propTypes = { clientId: PropTypes.string, productId: PropTypes.string, productName: PropTypes.string, setUnsavedChanges: PropTypes.func, onGuidelines: PropTypes.func, children: PropTypes.node };

// ── Product image library ────────────────────────────────────────────────────

const ADD_MODES = [
  { key: "page", label: "From a webpage", icon: Globe },
  { key: "upload", label: "Upload", icon: Upload },
  { key: "url", label: "Image URL", icon: Link },
];

function ProductImageLibrary({ productId, productName, models, assets, loadAssets }) {
  const [filter, setFilter] = useState("all");
  const [mode, setMode] = useState("page");
  const [assetType, setAssetType] = useState("hero_product");
  const [imageUrl, setImageUrl] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(null); // upload | url | scan | import | save
  const [notice, setNotice] = useState(null);
  const [err, setErr] = useState(null);

  const counts = useMemo(() => {
    const map = new Map();
    for (const a of assets) map.set(a.assetType, (map.get(a.assetType) || 0) + 1);
    return map;
  }, [assets]);
  const visible = filter === "all" ? assets : assets.filter((a) => a.assetType === filter);
  useEffect(() => { if (filter !== "all" && !counts.has(filter)) setFilter("all"); }, [counts, filter]);

  const run = async (kind, fn) => {
    setErr(null); setNotice(null); setBusy(kind);
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(null); }
  };
  const onUploadFile = (e) => {
    const file = e.target.files?.[0];
    if (file) e.target.value = "";
    if (!file || !productId) return;
    run("upload", async () => {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await creativeApi.uploadAsset(productId, { dataBase64: dataUrl, assetType });
      await loadAssets();
      setNotice(`Added as ${assetLabel(assetType).toLowerCase()}.`);
    });
  };
  const addUrl = () => imageUrl.trim() && run("url", async () => {
    await creativeApi.addAsset(productId, { assetUrl: imageUrl.trim(), assetType });
    setImageUrl("");
    await loadAssets();
    setNotice(`Added as ${assetLabel(assetType).toLowerCase()}.`);
  });
  const scan = () => pageUrl.trim() && run("scan", async () => {
    setCandidates([]); setPicked(new Set());
    const r = await creativeApi.scrapeAssets(productId, pageUrl.trim());
    setCandidates(r.images || []);
    if (!(r.images || []).length) setNotice("No usable images found on that page.");
  });
  const autoImport = () => run("import", async () => {
    const r = await creativeApi.importBrandAssets(productId, pageUrl.trim() || undefined, models.forRun(RUN_OPERATIONS.assets));
    models.reset(RUN_OPERATIONS.assets);
    setNotice(r.message || `Imported ${r.imported} · skipped ${r.skipped} of ${r.total_candidates} images found.`);
    await loadAssets();
  });
  const saveScraped = () => picked.size && run("save", async () => {
    await creativeApi.saveScrapedAssets(productId, [...picked], assetType);
    setNotice(`Saved ${picked.size} image${picked.size === 1 ? "" : "s"} as ${assetLabel(assetType).toLowerCase()}.`);
    setCandidates([]); setPicked(new Set());
    await loadAssets();
  });
  const removeAsset = (id) => run("remove", async () => { await creativeApi.deleteAsset(productId, id); await loadAssets(); });
  const togglePick = (url) => setPicked((current) => {
    const next = new Set(current);
    if (next.has(url)) next.delete(url); else next.add(url);
    return next;
  });

  const paper = usePaperLook();
  const typeSelect = (
    <Select value={assetType} onValueChange={setAssetType}>
      <SelectTrigger className={paper ? "csp-pick csp-pr-typeselect" : "cs-weekly-filter-select cs-brand-type-select px-3"} aria-label="Tag new images as"><SelectValue /></SelectTrigger>
      <SelectContent className="cs-select-content bg-white">
        {ASSET_TYPES.map((type) => <SelectItem key={type} value={type}>Tag as: {assetLabel(type)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
  const clearCandidates = () => { setCandidates([]); setPicked(new Set()); };
  const candidateTiles = candidates.map((candidate) => {
    const on = picked.has(candidate.url);
    return (
      <button type="button" key={candidate.url} onClick={() => togglePick(candidate.url)} aria-pressed={on} className={`cs-brand-tile is-pickable ${on ? "is-picked" : ""}`}>
        <img src={candidate.url} alt={candidate.alt || "Image found on the page"} loading="lazy" />
        <span className="cs-brand-check">{on && <Check className="h-3 w-3" />}</span>
      </button>
    );
  });
  const assetTiles = visible.map((asset) => {
    const locked = LOCKED_TYPES.has(asset.assetType);
    return (
      <article key={asset.id} className="cs-brand-tile">
        <img src={asset.imageUrl || asset.assetUrl} alt={asset.description || assetLabel(asset.assetType)} loading="lazy" />
        <span className={`cs-brand-badge ${locked ? "is-locked" : ""}`} title={locked ? "Locked: the generator reproduces this exactly" : "Style reference"}>
          {locked && <Lock className="h-2.5 w-2.5" />}{assetLabel(asset.assetType)}
        </span>
        <button type="button" onClick={() => removeAsset(asset.id)} disabled={busy === "remove"} aria-label="Remove image" className="cs-brand-remove"><Trash2 className="h-3.5 w-3.5" /></button>
        {asset.description && <p className="cs-brand-caption" title={asset.description}>{asset.description}</p>}
      </article>
    );
  });
  const saveSelectedButton = (
    <button type="button" onClick={saveScraped} disabled={picked.size === 0 || Boolean(busy)} className="cs-primary-button !h-9 !min-h-9 !rounded-[13px] !px-4 !text-[12.5px]">
      {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}Save {picked.size || ""} selected
    </button>
  );
  const autoImportButton = (
    <button type="button" onClick={autoImport} disabled={Boolean(busy)} className="cs-primary-button !h-10 !min-h-10 !rounded-[14px] !px-4 !text-[13px]">
      {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy === "import" ? "Importing…" : "Auto-import"}
    </button>
  );
  const importModels = <RunModelControls models={models} operations={RUN_OPERATIONS.assets} title="Model for the next auto-import" disabled={busy === "import"} />;

  // Paper look: an "add images" card, then the library as tiles on the canvas.
  if (paper) {
    return (
      <PaperSection id="cs-pr-images" title="Product image library"
        description={<>Reference images the static ad generator works from{productName ? ` for ${productName}` : ""}. <Lock className="inline h-3.5 w-3.5 -translate-y-px" aria-hidden="true" /> Locked types (hero product, UI screenshot, phone mockup, logo) are reproduced exactly; lifestyle and illustration images guide the style.</>}>
        {!productId ? <p className="csp-muted">Select a product above to manage its images.</p> : (
          <div className="csp-pr-images">
            <div className="csp-card csp-pr-add">
              <header className="csp-pr-add__head">
                <div>
                  <h3 className="csp-subhead">Add images</h3>
                  <div className="csp-pills" role="tablist" aria-label="Add images">
                    {ADD_MODES.map(({ key, label, icon: Icon }) => (
                      <button key={key} type="button" role="tab" aria-selected={mode === key} onClick={() => setMode(key)}
                        className={`csp-pill csp-pr-pill ${mode === key ? "is-active" : ""}`}>
                        <Icon aria-hidden="true" />{label}
                      </button>
                    ))}
                  </div>
                </div>
                {mode !== "page" && typeSelect}
              </header>

              {mode === "upload" && (
                <label className={`csp-pr-drop ${busy === "upload" ? "is-busy" : ""}`}>
                  {busy === "upload" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
                  <strong>{busy === "upload" ? "Uploading…" : "Choose an image to upload"}</strong>
                  <span>PNG, JPG or WebP. It&apos;s saved as {assetLabel(assetType).toLowerCase()}.</span>
                  <input type="file" accept="image/*" onChange={onUploadFile} className="sr-only" disabled={Boolean(busy)} />
                </label>
              )}

              {mode === "url" && (
                <form className="csp-pr-inlineform" onSubmit={(e) => { e.preventDefault(); addUrl(); }}>
                  <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…/product.jpg" aria-label="Image URL" className="csp-input" />
                  <button type="submit" disabled={!imageUrl.trim() || Boolean(busy)} className="csp-btn is-outline">
                    {busy === "url" ? <Loader2 className="animate-spin" /> : <Plus />}Add image
                  </button>
                </form>
              )}

              {mode === "page" && (
                <>
                  <label className="csp-field">
                    <span className="csp-label">Page to read</span>
                    <input value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} placeholder="https://your-store.com/product" className="csp-input" />
                    <span className="csp-hint">Leave blank to use the product URL for auto-import.</span>
                  </label>
                  <div className="csp-pr-choices">
                    <div className="csp-pr-choice">
                      <div><strong>Review images</strong><p>Scan the page and pick which images to keep, then tag them yourself.</p></div>
                      <button type="button" onClick={scan} disabled={!pageUrl.trim() || Boolean(busy)} className="csp-btn is-outline">
                        {busy === "scan" ? <Loader2 className="animate-spin" /> : <ScanSearch />}{busy === "scan" ? "Scanning…" : "Review images"}
                      </button>
                    </div>
                    <div className="csp-pr-choice">
                      <div><strong>Auto-import</strong><p>AI picks up to 8 useful images and tags each one. Review the result below.</p></div>
                      {autoImportButton}
                    </div>
                  </div>
                  <div className="csp-pr-models">{importModels}</div>
                </>
              )}

              {notice && <p className="csp-pr-notice" role="status">{notice}</p>}
              <ErrorBanner message={err} />

              {candidates.length > 0 && (
                <div className="csp-pr-found">
                  <div className="csp-pr-found__bar">
                    <span className="csp-muted">{candidates.length} found · {picked.size} selected</span>
                    <div className="csp-pr-found__actions">
                      {typeSelect}
                      <button type="button" onClick={clearCandidates} className="csp-btn is-quiet is-small">Cancel</button>
                      {saveSelectedButton}
                    </div>
                  </div>
                  <div className="cs-brand-masonry is-dense">{candidateTiles}</div>
                </div>
              )}
            </div>

            {assets.length === 0 ? (
              <PaperEmpty icon={ImageIcon} title="No product images yet" hint="Import them from the product page or upload your own." />
            ) : (
              <div className="csp-pr-library">
                <div className="csp-chips" role="tablist" aria-label="Filter images by tag">
                  <button type="button" role="tab" aria-selected={filter === "all"} onClick={() => setFilter("all")} className={`csp-chip ${filter === "all" ? "is-active" : ""}`}>All <span>{assets.length}</span></button>
                  {[...counts.entries()].map(([type, n]) => (
                    <button key={type} type="button" role="tab" aria-selected={filter === type} onClick={() => setFilter(type)} className={`csp-chip ${filter === type ? "is-active" : ""}`}>
                      {assetLabel(type)} <span>{n}</span>
                    </button>
                  ))}
                </div>
                <div className="cs-brand-masonry">{assetTiles}</div>
              </div>
            )}
          </div>
        )}
      </PaperSection>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="cs-brand-section-title"><ImageIcon className="h-[18px] w-[18px] text-orange-500" />Product image library{productName ? <span className="font-normal text-neutral-400">· {productName}</span> : null}</h2>
        <p className="cs-brand-section-hint">
          Reference images the static ad generator works from. <Lock className="inline h-3 w-3 -translate-y-px" /> Locked types (hero product, UI screenshot, phone mockup, logo) are reproduced exactly; lifestyle and illustration images guide the style.
        </p>
      </div>

      {!productId ? <p className="text-sm text-neutral-400">Select a product above to manage its images.</p> : (
        <div className="grid gap-5">
          <div className="cs-guide-card">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="cs-weekly-switcher is-compact" role="tablist" aria-label="Add images">
                {ADD_MODES.map(({ key, label, icon: Icon }) => (
                  <button key={key} type="button" role="tab" aria-selected={mode === key} onClick={() => setMode(key)}
                    className={`cs-weekly-switcher__item ${mode === key ? "is-active" : ""}`}>
                    <Icon className="h-3.5 w-3.5" />{label}
                  </button>
                ))}
              </div>
              {mode !== "page" && typeSelect}
            </header>

            {mode === "upload" && (
              <label className={`cs-brand-dropzone ${busy === "upload" ? "is-busy" : ""}`}>
                {busy === "upload" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
                <strong>{busy === "upload" ? "Uploading…" : "Choose an image to upload"}</strong>
                <span>PNG, JPG or WebP. It&apos;s saved as {assetLabel(assetType).toLowerCase()}.</span>
                <input type="file" accept="image/*" onChange={onUploadFile} className="hidden" disabled={Boolean(busy)} />
              </label>
            )}

            {mode === "url" && (
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); addUrl(); }}>
                <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…/product.jpg" className="cs-brand-input flex-1" />
                <button type="submit" disabled={!imageUrl.trim() || Boolean(busy)} className="cs-brand-secondary">
                  {busy === "url" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add image
                </button>
              </form>
            )}

            {mode === "page" && (
              <div className="grid gap-3">
                <input value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} placeholder="Page URL (leave blank to use the product URL for auto-import)" className="cs-brand-input" />
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="cs-brand-option">
                    <div><strong>Review images</strong><p>Scan the page and pick which images to keep, then tag them yourself.</p></div>
                    <button type="button" onClick={scan} disabled={!pageUrl.trim() || Boolean(busy)} className="cs-brand-secondary">
                      {busy === "scan" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}{busy === "scan" ? "Scanning…" : "Review images"}
                    </button>
                  </div>
                  <div className="cs-brand-option">
                    <div><strong>Auto-import</strong><p>AI picks up to 8 useful images and tags each one. Review the result below.</p></div>
                    {autoImportButton}
                  </div>
                </div>
                {importModels}
              </div>
            )}

            {notice && <p className="text-xs font-medium text-emerald-700">{notice}</p>}
            <ErrorBanner message={err} />

            {candidates.length > 0 && (
              <div className="cs-brand-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-500">{candidates.length} found · {picked.size} selected</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {typeSelect}
                    <button type="button" onClick={clearCandidates} className="cs-brand-secondary is-small">Cancel</button>
                    {saveSelectedButton}
                  </div>
                </div>
                <div className="cs-brand-masonry is-dense">
                  {candidateTiles}
                </div>
              </div>
            )}
          </div>

          {assets.length === 0 ? (
            <div className="cs-brand-empty"><ImageIcon className="h-5 w-5" />No product images yet. Import them from the product page or upload your own.</div>
          ) : (
            <div className="space-y-3">
              <div className="cs-weekly-switcher is-compact" role="tablist" aria-label="Filter images by tag">
                <button type="button" role="tab" aria-selected={filter === "all"} onClick={() => setFilter("all")} className={`cs-weekly-switcher__item ${filter === "all" ? "is-active" : ""}`}>All <span>{assets.length}</span></button>
                {[...counts.entries()].map(([type, n]) => (
                  <button key={type} type="button" role="tab" aria-selected={filter === type} onClick={() => setFilter(type)} className={`cs-weekly-switcher__item ${filter === type ? "is-active" : ""}`}>
                    {assetLabel(type)} <span>{n}</span>
                  </button>
                ))}
              </div>
              <div className="cs-brand-masonry">
                {assetTiles}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
ProductImageLibrary.propTypes = { productId: PropTypes.string, productName: PropTypes.string, models: PropTypes.object.isRequired, assets: PropTypes.array.isRequired, loadAssets: PropTypes.func.isRequired };

// ── Guideline building blocks ────────────────────────────────────────────────

function GuidelineCard({ id, icon: Icon, title, description, children, className = "", action = null }) {
  const paper = usePaperLook();
  if (paper) {
    return (
      <section id={id} className={`csp-card csp-pr-guide ${className ? "is-wide" : ""}`}>
        <header className="csp-pr-guide__head">
          <div className="min-w-0"><h3>{title}</h3>{description && <p className="csp-hint">{description}</p>}</div>
          {action}
        </header>
        {children}
      </section>
    );
  }
  return (
    <section className={`cs-guide-card ${className}`}>
      <header className="flex items-start gap-3">
        <span className="cs-guide-card__icon"><Icon className="h-4 w-4" /></span>
        <div><h3 className="cs-guide-card__title">{title}</h3>{description && <p className="cs-guide-card__hint">{description}</p>}</div>
      </header>
      {children}
    </section>
  );
}
GuidelineCard.propTypes = { id: PropTypes.string, icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, description: PropTypes.string, children: PropTypes.node, className: PropTypes.string, action: PropTypes.node };

// Paper: the palette as big swatches. Hover one to edit or remove it; the last tile adds a color.
const PALETTE_GROUPS = [["primaryColors", "Primary"], ["secondaryColors", "Secondary"], ["accentColors", "Accent"]];
const fullHex = (hex) => /^#[0-9a-fA-F]{6}$/.test(hex || "");
function PaletteEditor({ guidelines, set }) {
  const [editing, setEditing] = useState(null); // { key, index }
  const items = PALETTE_GROUPS.flatMap(([key, role]) => guidelines[key].map((row, index) => ({ key, role, index, row })));
  const update = (key, index, patch) => set(key)(guidelines[key].map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  const remove = (key, index) => { setEditing(null); set(key)(guidelines[key].filter((_, rowIndex) => rowIndex !== index)); };
  const move = (key, index, to) => {
    if (to === key) return;
    const row = guidelines[key][index];
    set(key)(guidelines[key].filter((_, rowIndex) => rowIndex !== index));
    set(to)([...guidelines[to], row]);
    setEditing({ key: to, index: guidelines[to].length });
  };
  const add = () => {
    set("primaryColors")([...guidelines.primaryColors, { hex: "#000000", name: "", usage: "" }]);
    setEditing({ key: "primaryColors", index: guidelines.primaryColors.length });
  };
  return (
    <div className="csp-pr-bigswatches">
      {items.map(({ key, role, index, row }) => {
        const open = editing?.key === key && editing.index === index;
        const label = row.name || "Unnamed";
        return (
          <Popover key={`${key}-${index}`} open={open} onOpenChange={(next) => setEditing(next ? { key, index } : null)}>
            <PopoverAnchor asChild>
              <div className={`csp-pr-bigswatch ${open ? "is-open" : ""}`}>
                <span style={{ background: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(row.hex || "") ? row.hex : "transparent" }}>
                  <span className="csp-pr-bigswatch__tools">
                    <button type="button" onClick={() => setEditing({ key, index })} aria-label={`Edit ${label}`} title="Edit"><Pencil aria-hidden="true" /></button>
                    <button type="button" onClick={() => remove(key, index)} aria-label={`Remove ${label}`} title="Remove"><Trash2 aria-hidden="true" /></button>
                  </span>
                </span>
                <strong title={row.name || undefined}>{label}</strong>
                <small>{(row.hex || "").toUpperCase() || "No hex"} · {role}</small>
              </div>
            </PopoverAnchor>
            <PopoverContent align="start" sideOffset={8} collisionPadding={12} className="csp-scope csp-pr-pop csp-pr-colorpop">
              <div className="csp-pr-colorpop__top">
                <input type="color" aria-label="Pick a color" value={fullHex(row.hex) ? row.hex : "#000000"} onChange={(e) => update(key, index, { hex: e.target.value })} className="csp-pr-swatch" />
                <input value={row.hex || ""} onChange={(e) => update(key, index, { hex: e.target.value })} placeholder="#HEX" aria-label="Hex" className="csp-input csp-pr-hex" />
              </div>
              <label className="csp-field"><span className="csp-label">Name</span>
                <input value={row.name || ""} onChange={(e) => update(key, index, { name: e.target.value })} placeholder="Color name" className="csp-input" />
              </label>
              <label className="csp-field"><span className="csp-label">Where to use it</span>
                <input value={row.usage || ""} onChange={(e) => update(key, index, { usage: e.target.value })} placeholder="CTAs, backgrounds, headlines…" className="csp-input" />
              </label>
              <div className="csp-field"><span className="csp-label">Role</span>
                <div className="csp-pills csp-pr-roles" role="group" aria-label="Color role">
                  {PALETTE_GROUPS.map(([groupKey, groupLabel]) => (
                    <button key={groupKey} type="button" aria-pressed={groupKey === key} onClick={() => move(key, index, groupKey)} className={`csp-pill ${groupKey === key ? "is-active" : ""}`}>{groupLabel}</button>
                  ))}
                </div>
              </div>
              <div className="csp-pr-colorpop__foot">
                <button type="button" onClick={() => remove(key, index)} className="csp-btn is-quiet is-small"><Trash2 aria-hidden="true" /> Remove</button>
                <button type="button" onClick={() => setEditing(null)} className="csp-btn is-primary is-small">Done</button>
              </div>
            </PopoverContent>
          </Popover>
        );
      })}
      <button type="button" onClick={add} className="csp-pr-bigswatch is-add" aria-label="Add a color">
        <span><Plus aria-hidden="true" /></span>
        <strong>Add color</strong>
      </button>
    </div>
  );
}
PaletteEditor.propTypes = { guidelines: PropTypes.object.isRequired, set: PropTypes.func.isRequired };

function Field({ label, children }) {
  const paper = usePaperLook();
  if (paper) return <label className="csp-field"><span className="csp-label">{label}</span>{children}</label>;
  return <label className="block"><span className="cs-brand-label">{label}</span>{children}</label>;
}
Field.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

function ColorRows({ label, hint, rows, onChange }) {
  const update = (index, key, value) => onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
  const paper = usePaperLook();
  const addColor = () => onChange([...rows, { hex: "#000000", name: "", usage: "" }]);
  if (paper) {
    return (
      <div className="csp-pr-palette">
        <div className="csp-pr-palette__head">
          <div><h4 className="csp-subhead">{label}</h4><p className="csp-hint">{hint}</p></div>
          <button type="button" onClick={addColor} className="csp-btn is-quiet is-small"><Plus aria-hidden="true" /> Add</button>
        </div>
        {rows.length === 0 && <p className="csp-pr-none">No colors detected</p>}
        {rows.map((row, index) => (
          <div key={`${label}-${index}`} className="csp-pr-color">
            <input aria-label={`${label} color ${index + 1}`} type="color" value={/^#[0-9a-fA-F]{6}$/.test(row.hex) ? row.hex : "#000000"} onChange={(e) => update(index, "hex", e.target.value)} className="csp-pr-swatch" />
            <div className="csp-pr-color__text">
              <input value={row.name || ""} onChange={(e) => update(index, "name", e.target.value)} placeholder="Color name" aria-label={`${label} color ${index + 1} name`} className="csp-pr-bare is-strong" />
              <input value={row.usage || ""} onChange={(e) => update(index, "usage", e.target.value)} placeholder="Usage" aria-label={`${label} color ${index + 1} usage`} className="csp-pr-bare" />
            </div>
            <input value={row.hex || ""} onChange={(e) => update(index, "hex", e.target.value)} placeholder="#HEX" aria-label={`${label} color ${index + 1} hex`} className="csp-input csp-pr-hex" />
            <button type="button" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))} aria-label={`Remove ${label} color`} className="csp-icon-btn csp-pr-remove"><Trash2 /></button>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="cs-brand-panel">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div><h4 className="text-[13px] font-semibold text-neutral-800">{label}</h4><p className="mt-0.5 text-[11px] leading-4 text-neutral-500">{hint}</p></div>
        <button type="button" onClick={addColor} className="cs-brand-add is-inline"><Plus className="h-3.5 w-3.5" /> Add</button>
      </div>
      <div className="space-y-2">
        {rows.length === 0 && <p className="cs-brand-placeholder">No colors detected</p>}
        {rows.map((row, index) => (
          <div key={`${label}-${index}`} className="cs-brand-row grid grid-cols-[38px_86px_1fr_auto] items-center gap-2">
            <input aria-label={`${label} color ${index + 1}`} type="color" value={/^#[0-9a-fA-F]{6}$/.test(row.hex) ? row.hex : "#000000"} onChange={(e) => update(index, "hex", e.target.value)} className="cs-brand-swatch" />
            <input value={row.hex || ""} onChange={(e) => update(index, "hex", e.target.value)} placeholder="#HEX" className="cs-brand-input is-compact font-mono text-xs" />
            <div className="grid min-w-0 gap-1">
              <input value={row.name || ""} onChange={(e) => update(index, "name", e.target.value)} placeholder="Color name" className="min-w-0 border-0 bg-transparent p-0 text-xs font-semibold text-neutral-800 outline-none placeholder:text-neutral-400" />
              <input value={row.usage || ""} onChange={(e) => update(index, "usage", e.target.value)} placeholder="Usage" className="min-w-0 border-0 bg-transparent p-0 text-[11px] text-neutral-500 outline-none placeholder:text-neutral-400" />
            </div>
            <button type="button" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))} aria-label={`Remove ${label} color`} className="p-1 text-neutral-300 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
ColorRows.propTypes = { label: PropTypes.string.isRequired, hint: PropTypes.string, rows: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

function FontRows({ rows, onChange }) {
  const update = (index, key, value) => onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
  const paper = usePaperLook();
  if (paper) {
    return (
      <div className="csp-pr-rows">
        {rows.length === 0 && <p className="csp-pr-none">No fonts detected</p>}
        {rows.map((row, index) => (
          <div key={`font-${index}`} className="csp-pr-font">
            <input value={row.family || ""} onChange={(e) => update(index, "family", e.target.value)} placeholder="Font family" aria-label={`Font ${index + 1} family`} className="csp-input" />
            <input value={row.weight || ""} onChange={(e) => update(index, "weight", e.target.value)} placeholder="Weight" aria-label={`Font ${index + 1} weight`} className="csp-input" />
            <input value={row.usage || ""} onChange={(e) => update(index, "usage", e.target.value)} placeholder="Headlines, body, CTA…" aria-label={`Font ${index + 1} usage`} className="csp-input" />
            <button type="button" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))} aria-label="Remove font" className="csp-icon-btn csp-pr-remove"><Trash2 /></button>
          </div>
        ))}
        <button type="button" onClick={() => onChange([...rows, { family: "", weight: "", usage: "" }])} className="csp-btn is-quiet is-small csp-pr-addrow"><Plus aria-hidden="true" /> Add font</button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="cs-brand-placeholder">No fonts detected</p>}
      {rows.map((row, index) => (
        <div key={`font-${index}`} className="cs-brand-row grid gap-2 sm:grid-cols-[1.2fr_.6fr_1.3fr_auto] sm:items-center">
          <input value={row.family || ""} onChange={(e) => update(index, "family", e.target.value)} placeholder="Font family" className="cs-brand-input is-compact" />
          <input value={row.weight || ""} onChange={(e) => update(index, "weight", e.target.value)} placeholder="Weight" className="cs-brand-input is-compact" />
          <input value={row.usage || ""} onChange={(e) => update(index, "usage", e.target.value)} placeholder="Headlines, body, CTA…" className="cs-brand-input is-compact" />
          <button type="button" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))} aria-label="Remove font" className="justify-self-center p-2 text-neutral-300 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { family: "", weight: "", usage: "" }])} className="cs-brand-add"><Plus className="h-3.5 w-3.5" /> Add font</button>
    </div>
  );
}
FontRows.propTypes = { rows: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

function TagsField({ label, placeholder, values, onChange }) {
  const paper = usePaperLook();
  return (
    <Field label={label}>
      <GuideArea rows={3} maxHeight={200} value={(values || []).join(", ")} placeholder={placeholder} onChange={(e) => onChange(e.target.value.split(/[,\n]/).map((value) => value.trim()).filter(Boolean))} />
      <span className={paper ? "csp-hint" : "mt-1 block text-[11px] text-neutral-400"}>Separate with commas or new lines</span>
    </Field>
  );
}
TagsField.propTypes = { label: PropTypes.string.isRequired, placeholder: PropTypes.string, values: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

export function SnippetRows({ rows, onChange }) {
  const update = (index, key, value) => onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
  const paper = usePaperLook();
  if (paper) {
    return (
      <div className="csp-pr-rows">
        {rows.length === 0 && <p className="csp-pr-none">No customer language yet</p>}
        {rows.map((row, index) => (
          <div key={`snippet-${index}`} className="csp-pr-quote">
            <div className="csp-pr-quote__line">
              <span className="csp-pr-quote__mark" aria-hidden="true">“</span>
              <TextareaAutosize minRows={2} value={row.quote || ""} onChange={(e) => update(index, "quote", e.target.value)} placeholder="Exact customer phrase or characteristic brand language" aria-label={`Customer phrase ${index + 1}`} className="csp-pr-bare is-quote" />
              <button type="button" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))} aria-label="Remove language snippet" className="csp-icon-btn csp-pr-remove"><Trash2 /></button>
            </div>
            <input value={row.source || ""} onChange={(e) => update(index, "source", e.target.value)} placeholder="Source or context" aria-label={`Customer phrase ${index + 1} source`} className="csp-pr-bare is-source" />
          </div>
        ))}
        <button type="button" onClick={() => onChange([...rows, { quote: "", source: "" }])} className="csp-btn is-quiet is-small csp-pr-addrow"><Plus aria-hidden="true" /> Add language example</button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div key={`snippet-${index}`} className="cs-brand-row">
          <div className="flex gap-1">
            {/* Real quotation marks around the phrase, instead of a quote icon. */}
            <span className="cs-brand-quote-mark" aria-hidden="true">“</span>
            <textarea rows={2} value={row.quote || ""} onChange={(e) => update(index, "quote", e.target.value)} placeholder="Exact customer phrase or characteristic brand language" className="min-w-0 flex-1 resize-none border-0 bg-transparent p-0 text-sm text-neutral-800 outline-none placeholder:text-neutral-400" />
            <span className="cs-brand-quote-mark self-end" aria-hidden="true">”</span>
            <button type="button" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))} aria-label="Remove language snippet" className="self-start p-1 text-neutral-300 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <input value={row.source || ""} onChange={(e) => update(index, "source", e.target.value)} placeholder="Source or context" className="mt-2 w-full border-0 border-t border-neutral-200 bg-transparent px-0 pt-2 text-xs text-neutral-500 outline-none placeholder:text-neutral-400" />
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { quote: "", source: "" }])} className="cs-brand-add"><Plus className="h-3.5 w-3.5" /> Add language example</button>
    </div>
  );
}
SnippetRows.propTypes = { rows: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

// ── Brand font ──────────────────────────────────────────────────────────────
// The page draws the font's letters into a picture (the specimen), which the
// image model gets as a lettering guide. The font file itself is uploaded only
// when the user confirms their licence allows it; then formats that support it
// set the headline in the exact font.
const FONT_EXTENSIONS = ["ttf", "otf", "woff", "woff2"];
const SPECIMEN_LINES = [["ABCDEFGHIJKLM", 120], ["NOPQRSTUVWXYZ", 120], ["abcdefghijklm", 120], ["nopqrstuvwxyz", 120], ["0123456789 &?!%$.,'", 110], ["Real results, every day.", 96]];

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error("Couldn't read the file."));
  reader.readAsDataURL(file);
});

async function drawSpecimen(file) {
  const family = `BrandSpecimen${Date.now()}`;
  const face = new FontFace(family, await file.arrayBuffer());
  try { await face.load(); } catch { throw new Error("This file can't be read as a font."); }
  document.fonts.add(face);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1000;
    const c = canvas.getContext("2d");
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "#111111";
    let y = 140;
    for (const [line, start] of SPECIMEN_LINES) {
      let size = start;
      c.font = `${size}px "${family}"`;
      while (c.measureText(line).width > canvas.width - 120 && size > 40) { size -= 4; c.font = `${size}px "${family}"`; }
      c.fillText(line, 60, y);
      y += size * 1.32;
    }
    return canvas.toDataURL("image/png");
  } finally {
    document.fonts.delete(face);
  }
}

function BrandFontUpload({ clientId, font, onChange }) {
  const paper = usePaperLook();
  const [licensed, setLicensed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    const ext = file.name.toLowerCase().split(".").pop();
    const isImage = file.type.startsWith("image/");
    if (!isImage && !FONT_EXTENSIONS.includes(ext)) { setError("Choose a TTF, OTF or WOFF font file, or a picture of the letters."); return; }
    if (file.size > 6 * 1024 * 1024) { setError("The file must be under 6 MB."); return; }
    const sendFont = !isImage && licensed;
    if (sendFont && ext === "woff2") { setError("Headlines can be set from TTF, OTF or WOFF files. Upload the TTF or OTF version, or untick the licence box to use this one as a guide only."); return; }
    setBusy(true);
    try {
      const specimenBase64 = isImage ? await readAsDataUrl(file) : await drawSpecimen(file);
      const body = { clientId, specimenBase64, ...(isImage ? {} : { fileName: file.name }), ...(sendFont ? { fontBase64: await readAsDataUrl(file) } : {}) };
      onChange(await creativeApi.uploadBrandFont(body));
    } catch (err) { setError(err.message || "Upload failed"); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setError(null);
    try { onChange(await creativeApi.deleteBrandFont(clientId)); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const has = Boolean(font?.specimenPreviewUrl);
  return (
    <div className={paper ? "csp-field" : "mt-4 space-y-2"}>
      <span className={paper ? "csp-label" : "cs-brand-label"}>Headline font for statics</span>
      {has && (
        <div className="space-y-1.5">
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
            <img src={font.specimenPreviewUrl} alt="Font specimen" className="block max-h-40 w-full object-contain" />
          </div>
          <p className="text-xs leading-relaxed text-neutral-600">
            {font.name ? <span className="font-medium text-neutral-800">{font.name}. </span> : null}
            {font.hasFile
              ? "Headlines are set in this exact font on formats that support it; other text is drawn by the AI using this picture as a guide."
              : "The AI uses this picture as a guide for all text. Upload the font file with the licence box ticked to set headlines in the exact font."}
          </p>
        </div>
      )}
      <label className="flex items-start gap-2 text-xs leading-relaxed text-neutral-600">
        <input type="checkbox" checked={licensed} onChange={(e) => setLicensed(e.target.checked)} className="mt-0.5" />
        <span>My licence for this font allows uploading it to a web service, or it&apos;s a free font (for example from Google Fonts). Without this, only a picture of the letters is uploaded and the font file stays on your computer.</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${paper ? "csp-btn is-raised" : "cs-brand-secondary is-small"} cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {busy ? "Uploading…" : has ? "Replace font" : "Upload font"}
          <input type="file" accept=".ttf,.otf,.woff,.woff2,image/png,image/jpeg,image/webp" onChange={onFile} className="sr-only" disabled={busy} />
        </label>
        {has && (
          <button type="button" onClick={remove} disabled={busy} className={paper ? "csp-btn is-quiet is-small" : "cs-brand-secondary is-small"}>
            Remove
          </button>
        )}
      </div>
      <p className="text-xs leading-relaxed text-neutral-500">The headline weight works best (for example the Bold file). A photo or screenshot of the letters also works as a guide. Saved straight away.</p>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
BrandFontUpload.propTypes = {
  clientId: PropTypes.string,
  font: PropTypes.shape({ name: PropTypes.string, hasFile: PropTypes.bool, specimenPreviewUrl: PropTypes.string }),
  onChange: PropTypes.func.isRequired,
};
