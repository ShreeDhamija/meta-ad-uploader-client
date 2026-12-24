/**
 * "Start new static" (Generate → Statics): everything a run of static ads is
 * given, in one popup. Every choice starts on a default, so Generate works with
 * nothing changed. The choices are kept while the page stays open; the concept
 * references are for one run and are cleared once it starts.
 */
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Sparkles, X } from "../icons";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import { cn } from "@/lib/utils";
import { RUN_OPERATIONS } from "../run-model-operations";
import ConceptReferencePicker from "./ConceptReferencePicker";
import { StartAdvanced, StartDialog, StartField, StartNumber, StartSection, StartSelect, useProductPersonas } from "./StartDialog";

const AUTO = "auto";
const MODES = [
  { key: "strategist", label: "AI Strategist", hint: "Plans the formats and writes the copy for you." },
  { key: "manual", label: "Manual", hint: "You pick the format and the copy." },
];
// Also the look chips of the "Mix of 20" popup (MixDialog).
export const VISUAL_STYLES = [
  { key: AUTO, label: "Auto", hint: "Best fit for each ad" },
  { key: "photo_real", label: "Real photo", hint: "Looks shot on a phone, natural and unpolished" },
  { key: "studio", label: "Studio photo", hint: "Clean, lit product photography" },
  { key: "3d", label: "3D animated", hint: "Rendered characters and worlds, like an animated film" },
  { key: "illustration", label: "Illustration", hint: "Hand-drawn or painted look" },
  { key: "vintage_print", label: "Vintage print", hint: "Retro poster and old magazine feel" },
  { key: "paper_collage", label: "Paper collage", hint: "Cut paper and mixed media" },
  { key: "clay", label: "Clay", hint: "Stop-motion clay models" },
  { key: "flat_graphic", label: "Bold graphic", hint: "Flat shapes, big type, strong colour" },
];
const CREATIVITY = [
  { key: "inspired", label: "Inspired (new ad, same look)" },
  { key: "remix", label: "Remix (same layout, new copy)" },
];
const CREATIVITY_HELP = {
  inspired: "Keeps the reference's look but changes the headline, layout and main visual, so each image is a different ad.",
  remix: "Keeps the reference's layout and positions exactly and rewrites only the text for your product.",
};
const SIZES = [
  { key: AUTO, label: "Match layout reference" },
  { key: "1:1", label: "1:1" },
  { key: "4:5", label: "4:5" },
  { key: "9:16", label: "9:16" },
];
const ANGLE_MAX = 300;
const NOTES_MAX = 1000;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** One line saying where each ad's layout comes from. */
function layoutLine(path, layout, format) {
  if (path === "concept") return "Each ad follows the layout of a concept reference.";
  if (path === "template") return format ? `Each ad uses the ${format.category} format, with your copy.` : "The strategist picks a format for each ad. Your brand examples guide the look.";
  if (layout?.example) return `Each ad is rebuilt from ${layout.example.uploaded ? "your uploaded example" : "your top-spending brand example"} “${layout.example.name}”.`;
  if (layout?.product) return `Each ad is rebuilt from your product image “${layout.product}”.`;
  return null;
}

/**
 * `visual` is what Visual inspiration last reported (null until it has). `blocked` is the page's own
 * reason a run cannot start now. `onRun(body, shape)` starts the run and resolves to an error
 * message, or null once it has started.
 */
export default function StartStaticDialog({ open, onClose, productId, productType = null, clientId, formats, formatsLoading, models, visual, onOpenVisual, blocked = null, onRun }) {
  const [mode, setMode] = useState("manual");
  const [persona, setPersona] = useState("");
  const [angle, setAngle] = useState("");
  const [notes, setNotes] = useState("");
  const [formatSlug, setFormatSlug] = useState("");
  const [userInputs, setUserInputs] = useState({});
  const [filling, setFilling] = useState(false);
  const [visualStyle, setVisualStyle] = useState(AUTO);
  const [surprise, setSurprise] = useState(false);
  // The layouts to follow in this run: [{ id, name, imageUrl, adId }].
  const [concepts, setConcepts] = useState([]);
  const [conceptsOpen, setConceptsOpen] = useState(false);
  const [variationCount, setVariationCount] = useState(2);
  const [size, setSize] = useState(AUTO);
  const [withPortrait, setWithPortrait] = useState(false);
  const [creativityMode, setCreativityMode] = useState("inspired");
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState(null);
  // Asked for the first time the popup opens for a product.
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (open) { setOpened(true); setRunError(null); } }, [open]);
  const personas = useProductPersonas(productId, opened);

  // What was typed or picked for one product does not carry to the next; the mode, look and size do.
  useEffect(() => {
    setPersona(""); setAngle(""); setNotes(""); setUserInputs({}); setConcepts([]);
  }, [productId]);

  const manual = mode === "manual";
  // Formats written for software are offered only for a software product. A remembered format
  // that is not offered for this product counts as no choice ("Match my examples").
  const offeredFormats = productType === "saas" ? formats : formats.filter((item) => !item.softwareOnly);
  const chosenFormat = offeredFormats.find((item) => item.slug === formatSlug) || null;
  const format = manual ? chosenFormat : null;
  const inputFields = format?.requiresUserInput || [];
  const filled = (key) => userInputs[key] != null && userInputs[key] !== "";
  // How the backend builds each image (see generate-ad.ts): a concept reference always wins; the
  // strategist and a manual format with filled copy use the format's template; otherwise the
  // layout reference is rebuilt.
  const path = concepts.length ? "concept" : !manual || (format && inputFields.some((field) => filled(field.key))) ? "template" : "reference";
  const includePortrait = withPortrait && (size === "1:1" || size === "4:5");
  const ratio = size === AUTO ? null : size;

  const visualKnown = Boolean(visual?.loaded) && visual.productId === productId;
  const exampleCount = visual?.layout?.exampleCount || 0;
  const productCount = visual?.layout?.productCount || 0;
  const visualSummary = !visualKnown ? (visual?.error || "Loading your images…")
    : exampleCount + productCount === 0 ? "No images picked yet"
      : `${plural(exampleCount, "brand example")}, ${plural(productCount, "product image")}`;

  const layoutHint = visualKnown ? layoutLine(path, visual.layout, format) : null;

  const reason = blocked
    || (!visualKnown ? (visual?.error ? `${visual.error} Open Visual inspiration to retry.` : "Loading your images…") : null)
    || (!visual.ready && concepts.length === 0 ? "Pick at least one image in Visual inspiration, or a concept reference." : null)
    || (concepts.length > variationCount ? `You picked ${plural(concepts.length, "concept reference")} for ${plural(variationCount, "ad")}. Make more ads or remove a reference.` : null);

  const autofill = async () => {
    if (!productId || !formatSlug || filling) return;
    setFilling(true);
    try {
      const response = await creativeApi.fillCopy({
        productId, formatSlug, personaName: persona || undefined, angle: angle.trim() || undefined, notes: notes.trim() || undefined,
        aiSelections: models.forRun(RUN_OPERATIONS.fillCopy),
      });
      models.reset(RUN_OPERATIONS.fillCopy);
      setUserInputs((current) => ({ ...current, ...(response.user_inputs || {}) }));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setFilling(false);
    }
  };

  const submit = async () => {
    if (reason || starting) return;
    const copy = Object.fromEntries(inputFields.filter((field) => filled(field.key)).map((field) => [field.key, userInputs[field.key]]));
    setStarting(true); setRunError(null);
    const error = await onRun({
      generationMode: mode,
      persona: persona || undefined,
      angle: angle.trim() || undefined,
      notes: notes.trim() || undefined,
      visualStyle: visualStyle === AUTO ? undefined : visualStyle,
      surprise: !manual && surprise ? true : undefined,
      formatSlug: format?.slug,
      userInputs: Object.keys(copy).length ? copy : undefined,
      creativityMode,
      aspectRatio: ratio || undefined,
      includePortrait,
      variationCount,
      brandExampleAdIds: visual.brandExampleAdIds,
      productAssetIds: visual.productAssetIds,
      conceptReferenceIds: concepts.map((item) => item.id),
    }, { count: variationCount, ratios: includePortrait ? [ratio, "9:16"] : [ratio] });
    setStarting(false);
    if (error) { setRunError(error); return; }
    setConcepts([]);
    onClose();
  };

  const tabs = (
    <div className="csp-gn-start__tabs">
      <div className="csp-pills csp-gn-pills" role="tablist" aria-label="Who plans the ads">
        {MODES.map((item) => <button key={item.key} type="button" role="tab" aria-selected={mode === item.key} className={cn("csp-pill", mode === item.key && "is-active")} onClick={() => setMode(item.key)}>{item.label}</button>)}
      </div>
      <p className="csp-hint">{MODES.find((item) => item.key === mode).hint}</p>
    </div>
  );
  const personaOptions = [{ key: AUTO, label: "Auto" }, ...(personas || []).map((name) => ({ key: name, label: name }))];

  return (
    <StartDialog open={open} onClose={onClose} title="Start new static" top={tabs} reason={reason} error={runError}
      submitLabel={`Generate ${plural(variationCount, "ad")}`} submitting={starting} onSubmit={submit}>
      <StartSection title="Who it's for">
        <StartField label="Persona" hint={personas?.length === 0 ? "No personas yet for this product. Run Research to pick one here." : null}>
          <StartSelect label="Persona" value={persona || AUTO} onChange={(value) => setPersona(value === AUTO ? "" : value)} options={personaOptions} disabled={personas === null} />
        </StartField>
        <StartField label="Angle" optional text>
          <input type="text" className="csp-input" maxLength={ANGLE_MAX} value={angle} onChange={(event) => setAngle(event.target.value)} placeholder="For example: saves an hour a day" />
        </StartField>
        <StartField label="Notes" optional text count={notes ? `${notes.length}/${NOTES_MAX}` : null}>
          <textarea rows={2} className="csp-textarea" maxLength={NOTES_MAX} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Anything to steer it: an offer, a theme, a tone" />
        </StartField>
      </StartSection>

      {manual && (
        <StartSection title="Format and copy">
          <StartField label="Format" hint={!chosenFormat && !formatsLoading ? "Follows the layout of your brand examples or concept reference." : null}>
            <StartSelect label="Format" value={chosenFormat ? chosenFormat.slug : AUTO} disabled={formatsLoading} onChange={(value) => { setFormatSlug(value === AUTO ? "" : value); setUserInputs({}); }}
              options={[{ key: AUTO, label: formatsLoading ? "Loading formats…" : "Match my examples" }, ...offeredFormats.map((item) => ({ key: item.slug, label: item.category, group: item.groupLabel }))]} />
          </StartField>
          {inputFields.length > 0 && <>
            <div className="csp-gn-start__row">
              <span className="csp-hint">The copy for this format. Auto-fill writes it from your persona, angle and notes.</span>
              <button type="button" onClick={autofill} disabled={filling} className="csp-btn is-outline is-small"><Sparkles aria-hidden="true" />{filling ? "Filling…" : "Auto-fill"}</button>
            </div>
            {inputFields.map((field) => {
              const change = (event) => setUserInputs((current) => ({ ...current, [field.key]: event.target.value }));
              const shared = { value: userInputs[field.key] ?? "", onChange: change, placeholder: field.placeholder || "" };
              return (
                <StartField key={field.key} label={field.label || field.key} text>
                  {field.type === "textarea" ? <textarea rows={2} className="csp-textarea" {...shared} /> : <input type={field.type === "number" ? "number" : "text"} className="csp-input" {...shared} />}
                </StartField>
              );
            })}
          </>}
        </StartSection>
      )}

      <StartSection title="Look">
        <div className="csp-pills csp-gn-start__chips" role="radiogroup" aria-label="Visual style">
          {VISUAL_STYLES.map((item) => <button key={item.key} type="button" role="radio" aria-checked={visualStyle === item.key} title={item.hint} className={cn("csp-pill", visualStyle === item.key && "is-active")} onClick={() => setVisualStyle(item.key)}>{item.label}</button>)}
        </div>
        <p className="csp-hint">{VISUAL_STYLES.find((item) => item.key === visualStyle).hint}.</p>
        {!manual && (
          <label className="csp-gn-start__row is-toggle">
            <span className="csp-field">
              <span className="csp-label">Surprise me</span>
              <span className="csp-hint">Unusual, scroll-stopping visual ideas. Your product, copy and fonts stay.</span>
            </span>
            <Switch checked={surprise} onCheckedChange={setSurprise} className="csp-gn-switch" aria-label="Surprise me" />
          </label>
        )}
      </StartSection>

      <StartSection title="Images">
        <div className="csp-gn-start__row">
          <span className="csp-field">
            <span className="csp-label">Visual inspiration</span>
            <span className={cn("csp-hint", visual?.error && !visualKnown && "csp-gn-error")}>{visualSummary}</span>
          </span>
          <button type="button" className="csp-btn is-outline is-small" onClick={onOpenVisual}>Change</button>
        </div>
        <div className="csp-gn-start__row">
          <span className="csp-field">
            <span className="csp-label">Layout to follow <span className="csp-gn-ask__opt">(optional, this run only)</span></span>
            {concepts.length === 0 ? <span className="csp-hint">Pick an ad from your swipe file and each new ad copies its layout.</span> : (
              <span className="csp-gn-start__thumbs" title={concepts.map((item) => item.name).join(", ")}>
                {concepts.map((item) => <img key={item.id} src={item.imageUrl} alt={item.name || "Concept reference"} />)}
                <span className="csp-hint">{plural(concepts.length, "reference")} picked</span>
                <button type="button" className="csp-icon-btn" aria-label="Remove the concept references" onClick={() => setConcepts([])}><X /></button>
              </span>
            )}
          </span>
          <button type="button" className="csp-btn is-outline is-small" onClick={() => setConceptsOpen(true)} disabled={!clientId}>Concept reference</button>
        </div>
        {layoutHint && <p className="csp-hint">{layoutHint}</p>}
        <ConceptReferencePicker open={conceptsOpen} onClose={() => setConceptsOpen(false)} clientId={clientId} productId={productId} max={variationCount} value={concepts} onChange={setConcepts} />
      </StartSection>

      <StartSection title="Output">
        <div className="csp-gn-ask__row">
          <StartField label="How many ads">
            <StartNumber label="How many ads" value={variationCount} min={1} max={8} onChange={setVariationCount} />
          </StartField>
          <StartField label="Size">
            <StartSelect label="Size" value={size} onChange={setSize} options={SIZES.map((option) => (option.key === AUTO && path === "template" ? { ...option, label: "Square (1:1)" } : option))} />
          </StartField>
        </div>
        {(size === "1:1" || size === "4:5") && (
          <label className="csp-gn-start__check">
            <input type="checkbox" checked={withPortrait} onChange={(event) => setWithPortrait(event.target.checked)} />
            <span>Also make a 9:16 version of each{includePortrait ? ` (${variationCount * 2} images in total)` : ""}</span>
          </label>
        )}
      </StartSection>

      <StartAdvanced models={models} operations={RUN_OPERATIONS.statics} disabled={starting || filling}>
        {path !== "template" && (
          <StartField label="Creativity" hint={CREATIVITY_HELP[creativityMode]}>
            <StartSelect label="Creativity" value={creativityMode} onChange={setCreativityMode} options={CREATIVITY} />
          </StartField>
        )}
      </StartAdvanced>
    </StartDialog>
  );
}

StartStaticDialog.propTypes = {
  open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, productId: PropTypes.string, productType: PropTypes.string, clientId: PropTypes.string,
  formats: PropTypes.array.isRequired, formatsLoading: PropTypes.bool, models: PropTypes.object.isRequired,
  visual: PropTypes.object, onOpenVisual: PropTypes.func.isRequired, blocked: PropTypes.string, onRun: PropTypes.func.isRequired,
};
