/**
 * "Start new static" (Generate → Statics): everything a run of static ads is
 * given, in one popup. Every choice starts on a default, so Generate works with
 * nothing changed. The choices are kept while the page stays open; the concept
 * references are for one run and are cleared once it starts.
 */
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Sparkles, X } from "../icons";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { creativeApi } from "@/lib/creativeApi";
import { cn } from "@/lib/utils";
import { RUN_OPERATIONS } from "../run-model-operations";
import ConceptReferencePicker from "./ConceptReferencePicker";
import { InfoTip, StartDialog, StartField, StartNumber, StartSection, StartSelect, useProductPersonas } from "./StartDialog";

const AUTO = "auto";
const MODES = [
  { key: "strategist", label: "AI Strategist", hint: "Plans the formats and writes the copy for you." },
  { key: "manual", label: "Manual", hint: "You pick the format and the copy." },
];
// Also the look chips of the "Create a mix" popup (MixDialog).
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
// How close each ad stays to the reference it is rebuilt from.
const CREATIVITY = [
  { key: "remix", label: "Copy the reference ad" },
  { key: "inspired", label: "New ad, borrow its colours and mood" },
];
const CREATIVITY_HELP = {
  remix: "Your version of that ad: same layout, same kind of visual and art style, with your product, brand colours, fonts and new copy.",
  inspired: "A different ad. Only the feel carries over: the colour mood, the kind of imagery (photo, illustration, 3D) and the type energy. The layout, headline and main visual are new.",
};
const VISUAL_HELP = "The brand example ads and product images every new ad is shown. They set the look, colours and product. Saved per product.";
const ANGLE_KINDS = { working: "Working", research: "From research", untapped: "Untapped" };
const MAX_ANGLE_CHIPS = 3;
const SIZES = [
  { key: AUTO, label: "Match layout reference" },
  { key: "1:1", label: "1:1" },
  { key: "4:5", label: "4:5" },
  { key: "9:16", label: "9:16" },
];
const ANGLE_MAX = 300;
const NOTES_MAX = 1000;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "corner_pill" → "Corner pill". */
const readable = (value) => {
  const text = String(value ?? "").replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
};
const OPTION_NAME = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
/** A copy field whose placeholder lists its allowed values ("corner_pill | banner_strip") is a choice: those values, else null. */
const optionsOf = (field) => {
  const parts = String(field?.placeholder || "").split("|").map((part) => part.trim());
  return parts.length > 1 && parts.every((part) => OPTION_NAME.test(part)) ? parts : null;
};

/** One line saying where each ad's layout comes from. */
function layoutLine(path, layout, format) {
  if (path === "concept") return null;
  if (path === "template") return format ? `Each ad uses the ${format.category} format, with your copy.` : "The strategist picks a format for each ad. Your brand examples guide the look.";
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
  // What was picked by hand; until then an ad made from a concept reference stays close to it.
  const [creativityPick, setCreativityPick] = useState(null);
  // What a concept reference gives the new ad.
  const [copyLayout, setCopyLayout] = useState(true);
  const [copyStyle, setCopyStyle] = useState(true);
  // Angles offered under the Angle box, kept with the product and persona they were asked for.
  const [suggested, setSuggested] = useState({ key: null, list: [] });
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

  // Asked for when the popup opens and when the persona changes. A late answer for another persona is dropped; a failure shows no chips.
  const suggestKey = `${productId || ""}|${persona}`;
  useEffect(() => {
    if (!open || !productId) return undefined;
    let live = true;
    creativeApi.angleSuggestions(productId, persona || undefined)
      .then((response) => {
        if (!live) return;
        const list = (Array.isArray(response?.suggestions) ? response.suggestions : []).filter((item) => typeof item?.text === "string" && item.text.trim());
        setSuggested({ key: suggestKey, list: list.slice(0, MAX_ANGLE_CHIPS) });
      })
      .catch(() => { if (live) setSuggested({ key: suggestKey, list: [] }); });
    return () => { live = false; };
  }, [open, productId, persona, suggestKey]);
  const angleChips = suggested.key === suggestKey ? suggested.list : [];

  const manual = mode === "manual";
  // Formats written for software are offered only for a software product. A remembered format
  // that is not offered for this product counts as no choice ("Auto").
  const offeredFormats = productType === "saas" ? formats : formats.filter((item) => !item.softwareOnly);
  const chosenFormat = offeredFormats.find((item) => item.slug === formatSlug) || null;
  const format = manual ? chosenFormat : null;
  const inputFields = format?.requiresUserInput || [];
  // A typed field counts once it has text; a choice once one of its own values is picked.
  const filled = (field) => {
    const value = userInputs[field.key];
    const options = optionsOf(field);
    return options ? options.includes(value) : value != null && value !== "";
  };
  // How the backend builds each image (see generate-ad.ts): a concept reference always wins; the
  // strategist and a manual format with filled copy use the format's template; otherwise the
  // layout reference is rebuilt.
  const path = concepts.length ? "concept" : !manual || (format && inputFields.some(filled)) ? "template" : "reference";
  // With a concept reference the two tick boxes decide; without one, the Creativity choice does.
  const creativityMode = concepts.length ? (copyLayout ? "remix" : "inspired") : (creativityPick || "inspired");
  // One of the two always stays ticked: unticking the last one ticks the other.
  const toggleCopy = (which) => {
    if (which === "layout") { if (copyLayout && !copyStyle) setCopyStyle(true); setCopyLayout(!copyLayout); }
    else { if (copyStyle && !copyLayout) setCopyLayout(true); setCopyStyle(!copyStyle); }
  };
  const copyHint = copyLayout && copyStyle ? "Your version of that ad: same layout, same kind of visual and art style, with your product, brand colours, fonts and new copy."
    : copyLayout ? "Everything sits where it does in the reference. The look comes from your brand and Visual inspiration."
      : "A new layout and visual in the reference's art style and mood (photo, illustration, 3D). Colours and fonts stay your brand's.";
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
      const written = { ...(response.user_inputs || {}) };
      // A choice comes back as one of its own values, however it was spelled.
      for (const field of inputFields) {
        const options = optionsOf(field);
        if (!options || typeof written[field.key] !== "string") continue;
        const value = written[field.key].trim().toLowerCase().replace(/[\s-]+/g, "_");
        if (options.includes(value)) written[field.key] = value; else delete written[field.key];
      }
      setUserInputs((current) => ({ ...current, ...written }));
      // Why a field was left blank (no matching review, a claim the brand's facts do not back, a compliance rule).
      if (response.note) toast.info("Some fields were left blank", { description: String(response.note).replace(/_/g, " ") });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setFilling(false);
    }
  };

  const submit = async () => {
    if (reason || starting) return;
    const copy = Object.fromEntries(inputFields.filter(filled).map((field) => [field.key, userInputs[field.key]]));
    // Once there is copy, a choice left on the default it shows is sent as that default.
    if (Object.keys(copy).length) {
      for (const field of inputFields) {
        if (copy[field.key] === undefined && optionsOf(field)?.includes(field.default)) copy[field.key] = field.default;
      }
    }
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
      referenceStyle: concepts.length && copyLayout && !copyStyle ? false : undefined,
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
        <div className="csp-field">
          <StartField label="Angle" optional text>
            <input type="text" className="csp-input" maxLength={ANGLE_MAX} value={angle} onChange={(event) => setAngle(event.target.value)} placeholder="For example: saves an hour a day" />
          </StartField>
          {angleChips.length > 0 && (
            <div className="csp-gn-angles" role="group" aria-label="Suggested angles">
              {angleChips.map((item) => (
                <button key={`${item.kind}:${item.text}`} type="button" className="csp-gn-angle" title={item.text} onClick={() => setAngle(item.text.trim().slice(0, ANGLE_MAX))}>
                  <span>{item.text}</span>
                  {ANGLE_KINDS[item.kind] && <small>{ANGLE_KINDS[item.kind]}</small>}
                </button>
              ))}
            </div>
          )}
        </div>
        <StartField label="Notes" optional text count={notes ? `${notes.length}/${NOTES_MAX}` : null}>
          <textarea rows={2} className="csp-textarea" maxLength={NOTES_MAX} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Anything to steer it: an offer, a theme, a tone" />
        </StartField>
      </StartSection>

      {manual && (
        <StartSection title="Format and copy">
          <StartField label="Format" hint={!chosenFormat && !formatsLoading ? "Follows your Visual inspiration and concept references, which you can select below." : null}>
            <StartSelect label="Format" value={chosenFormat ? chosenFormat.slug : AUTO} disabled={formatsLoading} onChange={(value) => { setFormatSlug(value === AUTO ? "" : value); setUserInputs({}); }}
              options={[{ key: AUTO, label: formatsLoading ? "Loading formats…" : "Auto" }, ...offeredFormats.map((item) => ({ key: item.slug, label: item.category, group: item.groupLabel }))]} />
          </StartField>
          {/* Only where an ad is rebuilt from your first Visual inspiration pick. */}
          {path === "reference" && (
            <StartField label="Creativity" hint={CREATIVITY_HELP[creativityMode]}>
              <StartSelect label="Creativity" value={creativityMode} onChange={setCreativityPick} options={CREATIVITY} />
            </StartField>
          )}
          {inputFields.length > 0 && <>
            <div className="csp-gn-start__row">
              <span className="csp-hint">The copy for this format. Auto-fill writes it from your persona, angle and notes.</span>
              <button type="button" onClick={autofill} disabled={filling} className="csp-btn is-outline is-small csp-gn-autofill"><Sparkles aria-hidden="true" />{filling ? "Filling…" : "Auto-fill"}</button>
            </div>
            {inputFields.map((field) => {
              const label = field.label || readable(field.key);
              const options = optionsOf(field);
              if (options) {
                // Shows the field's default until one is picked; with no default, "Auto" leaves it to the format.
                const fallback = options.includes(field.default) ? field.default : AUTO;
                return (
                  <StartField key={field.key} label={label}>
                    <StartSelect label={label} value={filled(field) ? userInputs[field.key] : fallback} onChange={(value) => setUserInputs((current) => ({ ...current, [field.key]: value === AUTO ? "" : value }))}
                      options={[...(fallback === AUTO ? [{ key: AUTO, label: "Auto" }] : []), ...options.filter((option) => option !== AUTO).map((option) => ({ key: option, label: readable(option) }))]} />
                  </StartField>
                );
              }
              const change = (event) => setUserInputs((current) => ({ ...current, [field.key]: event.target.value }));
              const shared = { value: userInputs[field.key] ?? "", onChange: change, placeholder: field.placeholder || "" };
              return (
                <StartField key={field.key} label={label} text>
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

      <StartSection title="References and inspiration">
        <div className="csp-gn-start__row">
          <span className="csp-field">
            <span className="csp-label csp-gn-start__labeltip">Visual inspiration<InfoTip label="What Visual inspiration is" text={VISUAL_HELP} /></span>
            <span className={cn("csp-hint", visual?.error && !visualKnown && "csp-gn-error")}>{visualSummary}</span>
          </span>
          <button type="button" className="csp-btn is-outline is-small" onClick={onOpenVisual}>Change</button>
        </div>
        <div className="csp-gn-start__row">
          <span className="csp-field">
            <span className="csp-label">Concept reference <span className="csp-gn-ask__opt">(optional, this run only)</span></span>
            {concepts.length === 0 ? <span className="csp-hint">Pick an ad from your swipe file to copy its layout, its style, or both.</span> : (
              <span className="csp-gn-start__thumbs" title={concepts.map((item) => item.name).join(", ")}>
                {concepts.map((item) => <img key={item.id} src={item.imageUrl} alt={item.name || "Concept reference"} />)}
                <span className="csp-hint">{plural(concepts.length, "reference")} picked</span>
                <button type="button" className="csp-icon-btn" aria-label="Remove the concept references" onClick={() => setConcepts([])}><X /></button>
              </span>
            )}
          </span>
          <button type="button" className="csp-btn is-outline is-small" onClick={() => setConceptsOpen(true)} disabled={!clientId}>Concept reference</button>
        </div>
        {concepts.length > 0 && (
          <div className="csp-gn-start__copy">
            <label className="csp-gn-start__check"><Checkbox className="csp-gn-start__tick" checked={copyLayout} onCheckedChange={() => toggleCopy("layout")} /><span>Copy its layout</span></label>
            <label className="csp-gn-start__check"><Checkbox className="csp-gn-start__tick" checked={copyStyle} onCheckedChange={() => toggleCopy("style")} /><span>Copy its style</span></label>
            <p className="csp-hint">{copyHint}</p>
          </div>
        )}
        {layoutHint && <p className="csp-hint">{layoutHint}</p>}
        <ConceptReferencePicker open={conceptsOpen} onClose={() => setConceptsOpen(false)} clientId={clientId} productId={productId} max={variationCount} value={concepts} onChange={setConcepts} />
      </StartSection>

      <StartSection title="Output">
        <div className="csp-gn-ask__row">
          <StartField label="How many ads" note="8 max">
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

    </StartDialog>
  );
}

StartStaticDialog.propTypes = {
  open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, productId: PropTypes.string, productType: PropTypes.string, clientId: PropTypes.string,
  formats: PropTypes.array.isRequired, formatsLoading: PropTypes.bool, models: PropTypes.object.isRequired,
  visual: PropTypes.object, onOpenVisual: PropTypes.func.isRequired, blocked: PropTypes.string, onRun: PropTypes.func.isRequired,
};
