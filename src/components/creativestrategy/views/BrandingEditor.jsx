import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { creativeApi } from "@/lib/creativeApi";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useJobRunner } from "../JobsContext";
import { announceBrandColors } from "../theme";
import TextareaAutosize from "react-textarea-autosize";
import { CsScrollArea, ViewLoading, ErrorBanner, EmptyState } from "../ui";
import { PaperSection } from "../paper/parts";
import ProductImages from "./ProductImages";
import "../paper/products.css";
import { Box, Check, Link, Loader2, Pencil, Plus, Trash2, Upload, X } from "../icons";

const EMPTY = {
  primaryColors: [], secondaryColors: [], accentColors: [], fonts: [],
  logoUrl: "", logoUsageRules: "", toneOfVoice: "", writingStyle: "",
  bannedWords: [], preferredVocabulary: [], copyDocText: "",
  complianceNotes: "", complianceProhibitedPhrases: [],
};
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

// A guideline text box: the scroll-area field.
function GuideArea({ rows = 4, maxHeight, ...props }) {
  return <PaperTextarea minRows={rows} maxHeight={maxHeight} {...props} />;
}
GuideArea.propTypes = { rows: PropTypes.number, maxHeight: PropTypes.number };

const NO_FONTS = { headline: null, subhead: null, body: null };

// The product's images (ProductImages) sit right under the logo and colors;
// `productType` picks their wording and `imagesExtra` goes under them (the
// packaging description). `children` follow the guidelines.
// `onGuidelines` hears the saved source notes, for the note under the product link.
export default function BrandingEditor({ clientId, productId, productType, imagesExtra, setUnsavedChanges, onGuidelines, children }) {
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
  const logoInput = useRef(null);
  // Brand fonts by role: { headline, subhead, body }, each { name, hasFile, specimenPreviewUrl } or null. Saved on upload, not with the guidelines.
  const [fontRoles, setFontRoles] = useState(NO_FONTS);
  const setFontRole = useCallback((role, value) => setFontRoles((current) => ({ ...current, [role]: value })), []);
  const tellParent = useRef(onGuidelines);
  tellParent.current = onGuidelines;
  // The product's images, edited in ProductImages below the logo and colors.
  const [assets, setAssets] = useState([]);
  // The product on screen, so a slow answer for one switched away from is dropped.
  const shownProduct = useRef(productId);
  shownProduct.current = productId;
  const loadAssets = useCallback(async () => {
    if (!productId) return;
    try { const r = await creativeApi.getAssets(productId); if (shownProduct.current === productId) setAssets(r.assets || []); } catch { /* non-fatal */ }
  }, [productId]);
  useEffect(() => { setAssets([]); loadAssets(); }, [loadAssets]);

  const load = useCallback(async () => {
    if (!clientId) { setG(EMPTY); setLoadedGuidelines(EMPTY); setLoading(false); return; }
    setLoading(true);
    setErr(null);
    try {
      const r = await creativeApi.getBranding(clientId, productId);
      if (shownProduct.current !== productId) return;
      const gd = r.guidelines || {};
      const next = {
        primaryColors: colorRows(gd.primaryColors), secondaryColors: colorRows(gd.secondaryColors), accentColors: colorRows(gd.accentColors),
        fonts: fontRows(gd.fonts), logoUrl: gd.logoUrl || "", logoUsageRules: gd.logoUsageRules || "",
        toneOfVoice: gd.toneOfVoice || "", writingStyle: gd.writingStyle || "",
        bannedWords: gd.bannedWords || [], preferredVocabulary: gd.preferredVocabulary || [],
        copyDocText: gd.copyDocText || "",
        complianceNotes: gd.complianceNotes || "", complianceProhibitedPhrases: gd.complianceProhibitedPhrases || [],
      };
      setFontRoles({ ...NO_FONTS, headline: r.font || null, ...r.fontRoles });
      if (gd.logoUrl && r.logoPreviewUrl) setLogoPreviews((current) => ({ ...current, [gd.logoUrl]: r.logoPreviewUrl }));
      setG(next);
      setLoadedGuidelines(next);
      announceBrandColors(productId, next.primaryColors);
      tellParent.current?.({ clientId, sourceNotes: next.copyDocText });
      setRefreshPending(false);
      setIsHumanEdited(Boolean(gd.isHumanEdited));
    } catch (e) { if (shownProduct.current === productId) setErr(e.message); } finally { if (shownProduct.current === productId) setLoading(false); }
  }, [clientId, productId]);

  useEffect(() => { load(); }, [load]);

  const dirty = JSON.stringify(g) !== JSON.stringify(loadedGuidelines);
  useJobRunner({
    kind: "ingest_context", productId, enabled: Boolean(clientId && productId),
    // Setup also saves images from the website, so the images are read again too.
    onComplete: () => { setRefreshPending(true); loadAssets(); },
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

  const save = async () => {
    setErr(null); setSaving(true);
    try {
      // The colors are saved on this product, the rest on the account.
      await creativeApi.saveBranding({ clientId, productId, ...g });
      setIsHumanEdited(true);
      setLoadedGuidelines(g);
      announceBrandColors(productId, g.primaryColors);
      tellParent.current?.({ clientId, sourceNotes: g.copyDocText });
      setJustSaved(true);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };
  const set = (key) => (value) => setG((current) => ({ ...current, [key]: value }));
  // Paper: each card has its own Save, top right. It is on when that card's fields changed.
  const cardSave = (keys) => {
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
      {/* The file input is hidden and opened from the button: a focusable off-screen input makes the page's scroll area jump. */}
      <input ref={logoInput} type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" onChange={uploadLogo} className="hidden" disabled={logoBusy} />
      <button type="button" onClick={() => logoInput.current?.click()} disabled={logoBusy} className={`${"csp-btn is-raised"} cursor-pointer ${logoBusy ? "pointer-events-none opacity-60" : ""}`}>
        {logoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {logoBusy ? "Uploading…" : g.logoUrl ? "Replace logo" : "Upload logo"}
      </button>
      {g.logoUrl && (
        <button type="button" onClick={() => set("logoUrl")("")} className="csp-btn is-quiet is-small">
          Remove
        </button>
      )}
    </>
  );
  const logoHint = "A transparent PNG or SVG works best. A product with its own Logo image (in its images below) uses that instead.";
  const logoFields = (
    <>
      <Field label="Logo URL"><div className="relative"><Link className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input value={logoIsUpload ? "" : g.logoUrl} onChange={text("logoUrl")} placeholder={logoIsUpload ? "Uploaded file (paste a URL to replace it)" : "https://…"} className="csp-input" style={{ paddingLeft: 38 }} /></div></Field>
      <Field label="Usage rules"><GuideArea rows={6} value={g.logoUsageRules} onChange={text("logoUsageRules")} placeholder="Minimum clear space, approved backgrounds, placement…" /></Field>
    </>
  );
  // Paper look: the brand at a glance. Logo and the palette as big swatches.
  const brandTop = (
    <section className="csp-card csp-pr-brandtop">
      <header className="csp-pr-ctx__head csp-pr-brandtop__head">
        <div className="min-w-0">
          <h3>Logo and colors</h3>
          <p className="csp-hint">The logo is shared by every product in the account. The colors are this product&apos;s own: hover one to edit or remove it.</p>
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
      </div>
    </section>
  );
  const cards = (
    <>
      {/* Paper edits the palette in the card at the top. */}

      <GuidelineCard title="Typography" description="Font families, weights and where each should appear." action={cardSave(["fonts"])}>
        <FontRows rows={g.fonts} onChange={set("fonts")} />
        <BrandFontUpload clientId={clientId} fontRoles={fontRoles} onRoleChange={setFontRole} />
      </GuidelineCard>

      <GuidelineCard title="Tone of voice" description="How the brand sounds and how its copy is built." action={cardSave(["toneOfVoice", "writingStyle"])}>
        <Field label="Voice characteristics"><GuideArea rows={4} value={g.toneOfVoice} onChange={text("toneOfVoice")} placeholder="Confident, candid, expert without being clinical…" /></Field>
        <Field label="Writing style"><GuideArea rows={4} value={g.writingStyle} onChange={text("writingStyle")} placeholder="Short sentences, concrete claims, conversational second person…" /></Field>
      </GuidelineCard>

      <GuidelineCard title="Copy guardrails" description="Vocabulary the generators should prefer or avoid." action={cardSave(["preferredVocabulary", "bannedWords"])}>
        <TagsField label="Preferred vocabulary" placeholder="clinically tested, everyday confidence, built to last" values={g.preferredVocabulary} onChange={set("preferredVocabulary")} />
        <TagsField label="Banned words and phrases" placeholder="miracle, guaranteed, cheap" values={g.bannedWords} onChange={set("bannedWords")} />
      </GuidelineCard>

      <GuidelineCard title="Compliance (regulated brands)" description="Optional. Claim limits every copy and image generator must follow." action={cardSave(["complianceNotes", "complianceProhibitedPhrases"])}>
        <Field label="What the brand may and may not claim"><GuideArea rows={4} value={g.complianceNotes} onChange={text("complianceNotes")} placeholder="Can say clinically studied. Cannot claim it cures, treats or is FDA approved…" /></Field>
        <TagsField label="Hard-blocked phrases" placeholder="cure, guaranteed results, FDA approved" values={g.complianceProhibitedPhrases} onChange={set("complianceProhibitedPhrases")} />
      </GuidelineCard>


      <GuidelineCard id="cs-pr-source" title="Source notes" description="A long-form brand bible or reference copy used as extra context." className="xl:col-span-2" action={cardSave(["copyDocText"])}>
        <GuideArea rows={6} maxHeight={360} value={g.copyDocText} onChange={text("copyDocText")} placeholder="Paste supporting brand guidance or reference copy here…" aria-label="Source notes" />
      </GuidelineCard>
    </>
  );
  const saveBar = false;

  // Paper look: two titled sections on the canvas, one white card per topic.
  return (
    <>
      <PaperSection id="cs-pr-brand" title="Brand guidelines" description={clientId && !loading ? reviewNote : undefined}
        actions={justSaved && !dirty ? <span className="csp-pr-saved"><Check aria-hidden="true" />Saved</span>
          : dirty ? <button type="button" onClick={() => setG(loadedGuidelines)} disabled={saving} className="csp-btn is-quiet is-small">Discard changes</button> : null}>
        {!clientId ? noAccount : loading ? loadingView : (
          <>
            {refreshNote && <p className="csp-banner is-info">{refreshNote}</p>}
            {brandTop}
          </>
        )}
        {/* Outside the loading switch, so a guidelines reload never drops an upload in progress. Keyed so it starts fresh per product. */}
        {clientId && productId && (
          <ProductImages key={`${productId}:${productType || ""}`} productId={productId} productType={productType} assets={assets} setAssets={setAssets} loadAssets={loadAssets}>
            {imagesExtra}
          </ProductImages>
        )}
        {clientId && !loading && (
          <>
            <div className="csp-pr-guides">{cards}</div>
            <ErrorBanner message={err} />
          </>
        )}
      </PaperSection>
      {children}
      {saveBar}
    </>
  );
}
BrandingEditor.propTypes = { clientId: PropTypes.string, productId: PropTypes.string, productType: PropTypes.string, imagesExtra: PropTypes.node, setUnsavedChanges: PropTypes.func, onGuidelines: PropTypes.func, children: PropTypes.node };

// ── Guideline building blocks ────────────────────────────────────────────────

function GuidelineCard({ id, title, description, children, className = "", action = null }) {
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
GuidelineCard.propTypes = { id: PropTypes.string, title: PropTypes.string.isRequired, description: PropTypes.string, children: PropTypes.node, className: PropTypes.string, action: PropTypes.node };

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
  return <label className="csp-field"><span className="csp-label">{label}</span>{children}</label>;
}
Field.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

function FontRows({ rows, onChange }) {
  const update = (index, key, value) => onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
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
FontRows.propTypes = { rows: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

function TagsField({ label, placeholder, values, onChange }) {
  return (
    <Field label={label}>
      <GuideArea rows={3} maxHeight={200} value={(values || []).join(", ")} placeholder={placeholder} onChange={(e) => onChange(e.target.value.split(/[,\n]/).map((value) => value.trim()).filter(Boolean))} />
      <span className="csp-hint">Separate with commas or new lines</span>
    </Field>
  );
}
TagsField.propTypes = { label: PropTypes.string.isRequired, placeholder: PropTypes.string, values: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

export function SnippetRows({ rows, onChange }) {
  const update = (index, key, value) => onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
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
SnippetRows.propTypes = { rows: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

// ── Brand fonts ─────────────────────────────────────────────────────────────
// The brand's type system: a headline, a subhead and a body font. For each one
// the page draws the font's letters into a picture (the specimen), which the
// image model gets as a lettering guide. The font file itself is uploaded only
// when the user confirms their licence allows it; then formats that support it
// set the text in the exact font.
const FONT_EXTENSIONS = ["ttf", "otf", "woff", "woff2"];
const MAX_FONT_BYTES = 6 * 1024 * 1024;
const FONT_ROLES = [
  { key: "headline", label: "Headline", unset: "Upload the headline weight, for example the Bold file" },
  { key: "subhead", label: "Subhead", unset: "Uses the headline font when not set" },
  { key: "body", label: "Body", unset: "Uses the headline font when not set" },
];
const NO_ROLE = "none";
const SPECIMEN_LINES = [["ABCDEFGHIJKLM", 120], ["NOPQRSTUVWXYZ", 120], ["abcdefghijklm", 120], ["nopqrstuvwxyz", 120], ["0123456789 &?!%$.,'", 110], ["Real results, every day.", 96]];
const extensionOf = (name) => name.toLowerCase().split(".").pop();
const fontFileId = (file) => `${file.name}:${file.size}:${file.lastModified}`;
const isSaved = (font) => Boolean(font && (font.specimenPreviewUrl || font.name || font.hasFile));

// A guess at a font's role from its file name: "Inter-SemiBold.ttf" is the subhead.
// Semibold is checked before bold, which also covers extrabold.
function roleFromName(name) {
  const text = name.toLowerCase().replace(/\.[^.]+$/, "");
  if (/semi[\s_-]?bold|demi[\s_-]?bold/.test(text)) return "subhead";
  if (/black|heavy|bold/.test(text)) return "headline";
  if (/medium/.test(text)) return "subhead";
  if (/regular|book|roman|light|thin|text/.test(text)) return "body";
  return null;
}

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

// Also on the Add Product popup's photos screen (ProductVisualsFields).
// The saved fonts come in as `fontRoles` ({ headline, subhead, body }) and each
// change goes out as `onRoleChange(role, font or null)`. A parent that only
// keeps the headline font can pass `font` and `onChange` instead.
export function BrandFontUpload({ clientId, font = null, onChange, fontRoles, onRoleChange, onPendingChange }) {
  const [licensed, setLicensed] = useState(false);
  const [chosen, setChosen] = useState([]); // [{ id, file, role, error }]: files picked and not saved yet
  const [busy, setBusy] = useState(null); // "save", or the role being removed
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [own, setOwn] = useState({}); // subhead and body, when the parent only keeps the headline font
  const fileInput = useRef(null);
  // Tells the Add Product popup that files with a role are waiting for "Save fonts".
  const pending = chosen.some((item) => item.role !== NO_ROLE);
  const reportPending = useRef(onPendingChange);
  reportPending.current = onPendingChange;
  useEffect(() => { reportPending.current?.(pending); }, [pending]);
  const saved = fontRoles || { headline: font, ...own };
  const report = (role, value) => {
    onRoleChange?.(role, value);
    if (role === "headline") onChange?.(value); else setOwn((current) => ({ ...current, [role]: value }));
  };

  const onPick = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const usable = files.filter((file) => (file.type.startsWith("image/") || FONT_EXTENSIONS.includes(extensionOf(file.name))) && file.size <= MAX_FONT_BYTES);
    setError(usable.length < files.length ? "Choose TTF, OTF or WOFF font files, or a picture of the letters, each under 6 MB." : null);
    setChosen((current) => {
      const fresh = usable.filter((file) => !current.some((item) => item.id === fontFileId(file)));
      const taken = new Set(current.map((item) => item.role));
      // One file on its own is the headline. Several are guessed from their names, each role once; the rest wait as "Don't use".
      const alone = current.length === 0 && fresh.length === 1;
      return [...current, ...fresh.map((file) => {
        let role = alone ? "headline" : roleFromName(file.name);
        if (!role || taken.has(role)) role = NO_ROLE; else taken.add(role);
        return { id: fontFileId(file), file, role, error: null };
      })];
    });
  };
  // A role belongs to one file: picking it here frees it on the file that had it.
  const setRole = (id, role) => setChosen((current) => current.map((item) => {
    if (item.id === id) return { ...item, role, error: null };
    return role !== NO_ROLE && item.role === role ? { ...item, role: NO_ROLE } : item;
  }));
  const unpick = (id) => setChosen((current) => current.filter((item) => item.id !== id));

  const upload = async ({ file, role }) => {
    const isImage = file.type.startsWith("image/");
    const sendFont = !isImage && licensed;
    if (sendFont && extensionOf(file.name) === "woff2") throw new Error("The exact font can be set from TTF, OTF or WOFF files. Use the TTF or OTF version, or untick the licence box to use this one as a guide only.");
    const specimenBase64 = isImage ? await readAsDataUrl(file) : await drawSpecimen(file);
    return creativeApi.uploadBrandFont({ clientId, role, specimenBase64, ...(isImage ? {} : { fileName: file.name }), ...(sendFont ? { fontBase64: await readAsDataUrl(file) } : {}) });
  };
  // One request per file that has a role, one after another.
  const save = async () => {
    const todo = chosen.filter((item) => item.role !== NO_ROLE);
    if (!todo.length || busy) return;
    setBusy("save"); setError(null);
    const failed = new Map();
    for (const [index, item] of todo.entries()) {
      setProgress(`Saving ${index + 1} of ${todo.length}…`);
      try { report(item.role, await upload(item)); }
      catch (err) { failed.set(item.id, err.message || "Upload failed"); }
    }
    // Saved files leave the list. Ones that failed stay, with the reason, to try again; so do files not given a role yet.
    setChosen((current) => current.filter((item) => failed.has(item.id) || item.role === NO_ROLE).map((item) => ({ ...item, error: failed.get(item.id) ?? null })));
    setBusy(null); setProgress(null);
  };
  const remove = async (role) => {
    setBusy(role); setError(null);
    try { await creativeApi.deleteBrandFont(clientId, role); report(role, null); }
    catch (err) { setError(err.message); } finally { setBusy(null); }
  };

  const ready = chosen.some((item) => item.role !== NO_ROLE);
  return (
    <div className="csp-field csp-pr-fonts">
      <span className="csp-label">Fonts for statics</span>
      <span className="csp-hint">Headline is used for headlines, Subhead for labels and buttons, Body for longer text. With only one font, it is used for everything.</span>
      <div className="csp-pr-fontslots">
        {FONT_ROLES.map(({ key, label, unset }) => {
          const slot = saved[key];
          const has = isSaved(slot);
          return (
            <div key={key} className={`csp-pr-fontslot ${has ? "" : "is-empty"}`}>
              <div className="csp-pr-fontslot__head">
                <strong>{label}</strong>
                {has && <button type="button" onClick={() => remove(key)} disabled={Boolean(busy)} className="csp-btn is-quiet is-small">{busy === key ? "Removing…" : "Remove"}</button>}
              </div>
              {has && slot.specimenPreviewUrl && <img src={slot.specimenPreviewUrl} alt={`${label} font specimen`} />}
              {has
                ? <p><b title={slot.name || undefined}>{slot.name || "Unnamed font"}</b>{slot.hasFile ? "Font file stored" : "Picture only, no font file"}</p>
                : <p><b>Not set</b>{unset}</p>}
            </div>
          );
        })}
      </div>
      <span className="csp-hint">A stored font file sets the text in the exact font on formats that support it. With a picture only, the AI uses the picture as a guide.</span>
      <label className="flex items-start gap-2 text-xs leading-relaxed text-neutral-600">
        <input type="checkbox" checked={licensed} onChange={(e) => setLicensed(e.target.checked)} disabled={Boolean(busy)} className="mt-0.5" />
        <span>My licence for this font allows uploading it to a web service, or it&apos;s a free font (for example from Google Fonts). Without this, only a picture of the letters is uploaded and the font file stays on your computer.</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {/* Hidden and opened from the button: a focusable off-screen input makes the page's scroll area jump. */}
        <input ref={fileInput} type="file" multiple accept=".ttf,.otf,.woff,.woff2,image/png,image/jpeg,image/webp" onChange={onPick} className="hidden" disabled={Boolean(busy)} />
        <button type="button" onClick={() => fileInput.current?.click()} disabled={Boolean(busy)} className={`csp-btn is-raised cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <Upload className="h-4 w-4" />{chosen.length ? "Add more files" : "Choose font files"}
        </button>
        <span className="csp-hint">You can choose several at once. A photo or screenshot of the letters also works as a guide.</span>
      </div>
      {chosen.length > 0 && (
        <div className="csp-pr-fontpicks">
          <span className="csp-hint">Not saved yet. Check the role of each file, then save.</span>
          {chosen.map((item) => (
            <div key={item.id} className="csp-pr-fontpick">
              <span className="csp-pr-fontpick__name" title={item.file.name}>{item.file.name}</span>
              <Select value={item.role} onValueChange={(role) => setRole(item.id, role)} disabled={Boolean(busy)}>
                <SelectTrigger className="csp-pick is-sm" aria-label={`Role of ${item.file.name}`}><SelectValue /></SelectTrigger>
                <SelectContent className="cs-select-content bg-white">
                  {FONT_ROLES.map(({ key, label }) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                  <SelectItem value={NO_ROLE}>Don&apos;t use</SelectItem>
                </SelectContent>
              </Select>
              <button type="button" onClick={() => unpick(item.id)} disabled={Boolean(busy)} aria-label={`Take ${item.file.name} off the list`} className="csp-icon-btn"><X aria-hidden="true" /></button>
              {item.error
                ? <span className="csp-hint csp-pr-error" role="alert">{item.error}</span>
                : isSaved(saved[item.role]) && <span className="csp-hint">Replaces the current {item.role} font.</span>}
            </div>
          ))}
          <div className="csp-pr-fontpicks__foot">
            <button type="button" onClick={save} disabled={!ready || Boolean(busy)} className="csp-btn is-primary is-small">
              {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}{busy === "save" ? progress || "Saving…" : "Save fonts"}
            </button>
            {!ready && <span className="csp-hint">Give at least one file a role.</span>}
          </div>
        </div>
      )}
      {error && <span className="csp-hint csp-pr-error" role="alert">{error}</span>}
    </div>
  );
}
const fontShape = PropTypes.shape({ name: PropTypes.string, hasFile: PropTypes.bool, specimenPreviewUrl: PropTypes.string });
BrandFontUpload.propTypes = {
  clientId: PropTypes.string,
  font: fontShape,
  onChange: PropTypes.func,
  fontRoles: PropTypes.shape({ headline: fontShape, subhead: fontShape, body: fontShape }),
  onRoleChange: PropTypes.func,
  onPendingChange: PropTypes.func,
};
