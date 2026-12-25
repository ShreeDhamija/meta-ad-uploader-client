/**
 * "Create a mix" (Generate → Statics): one batch of statics spread across the brand's products.
 * The AI Strategist picks the formats, so the popup only asks which products, how many,
 * the look, any notes and the size. Every choice starts on a default.
 */
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { cn } from "@/lib/utils";
import { StartDialog, StartField, StartSection, StartSelect } from "./StartDialog";
import { VISUAL_STYLES } from "./StartStaticDialog";

// The "Auto" chip of VISUAL_STYLES: no style is sent, so each ad gets its best fit.
const AUTO = "auto";
const SIZES = [
  { key: "1:1", label: "1:1" },
  { key: "4:5", label: "4:5" },
  { key: "9:16", label: "9:16" },
];
const MIN_ADS = 2;
const MAX_ADS = 20;
// With a 9:16 version of each ad a mix makes two images per ad, so it holds half as many (the backend's own limit).
const MAX_ADS_WITH_PORTRAIT = 10;
const MAX_PRODUCTS = 10;
const NOTES_MAX = 1000;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How `count` ads are split across `parts` products: evenly, the first ones taking the remainder (as the backend does). */
function mixShares(count, parts) {
  if (parts <= 0) return [];
  const base = Math.floor(count / parts);
  return Array.from({ length: parts }, (_, index) => base + (index < count % parts ? 1 : 0));
}

/**
 * `products` are the brand's products ({ id, name }). `blocked` is the page's own reason a run
 * cannot start now. `onRun(body)` starts the mix and resolves to an error message, or null once it has started.
 */
export default function MixDialog({ open, onClose, brandId = null, products, currentProductId = null, blocked = null, onRun }) {
  // The ticked product ids; null until one is changed, which means all of them.
  const [picked, setPicked] = useState(null);
  const [count, setCount] = useState(MAX_ADS);
  // The text in the "How many" box while it is being typed in (null otherwise). It is held to the
  // limits when the box is left, not on every key, so "15" can be typed when the lowest allowed is above 1.
  const [typing, setTyping] = useState(null);
  const [visualStyle, setVisualStyle] = useState(AUTO);
  const [notes, setNotes] = useState("");
  const [size, setSize] = useState("1:1");
  const [withPortrait, setWithPortrait] = useState(false);
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState(null);
  useEffect(() => { if (open) setRunError(null); }, [open]);
  // The products and what was typed belong to one brand; the look and the size carry over.
  useEffect(() => { setPicked(null); setNotes(""); }, [brandId]);

  // Ids from another brand's list count as no choice.
  const chosen = picked ? products.filter((product) => picked.includes(product.id)) : [];
  // By default the first ten, always with the product whose gallery is open (the mix's tile shows there).
  const firstTen = products.slice(0, MAX_PRODUCTS);
  const current = products.find((product) => product.id === currentProductId);
  const defaults = !current || firstTen.includes(current) ? firstTen : [...firstTen.slice(0, MAX_PRODUCTS - 1), current];
  const ticked = chosen.length ? chosen : defaults;
  const tickedIds = new Set(ticked.map((product) => product.id));
  // Each product gets at least one ad.
  const minAds = Math.max(MIN_ADS, ticked.length);
  const includePortrait = withPortrait && size !== "9:16";
  const maxAds = includePortrait ? MAX_ADS_WITH_PORTRAIT : MAX_ADS;
  const wanted = typing === null ? count : Math.round(Number(typing)) || 0;
  const total = Math.min(maxAds, Math.max(wanted, minAds));
  const shares = mixShares(total, ticked.length);
  const shareOf = (productId) => shares[ticked.findIndex((product) => product.id === productId)];

  const toggle = (productId) => {
    const next = tickedIds.has(productId) ? ticked.filter((product) => product.id !== productId).map((product) => product.id) : [...tickedIds, productId];
    if (next.length === 0 || next.length > MAX_PRODUCTS) return;
    setPicked(next);
  };

  const reason = blocked || (ticked.length === 0 ? "This brand has no products yet." : null);

  const submit = async () => {
    if (reason || starting) return;
    setStarting(true); setRunError(null);
    const error = await onRun({
      productIds: ticked.map((product) => product.id),
      count: total,
      notes: notes.trim() || undefined,
      visualStyle: visualStyle === AUTO ? undefined : visualStyle,
      aspectRatio: size,
      includePortrait,
    });
    setStarting(false);
    if (error) { setRunError(error); return; }
    onClose();
  };

  const intro = (
    <p className="csp-hint">
      {products.length > 1 ? "The AI Strategist makes a spread of different formats across your products." : "The AI Strategist makes a spread of different formats for this product."}
    </p>
  );

  return (
    <StartDialog open={open} onClose={onClose} title="Create a mix" top={intro} reason={reason} error={runError}
      submitLabel={`Generate ${plural(total, "ad")}`} submitting={starting} onSubmit={submit}>
      {products.length > 1 && (
        <StartSection title="Products">
          <div className="csp-gn-mix__products" role="group" aria-label="Products in this mix">
            {products.map((product) => {
              const on = tickedIds.has(product.id);
              // The last ticked one stays; a mix covers ten products at most.
              const locked = on ? ticked.length === 1 : ticked.length >= MAX_PRODUCTS;
              return (
                <label key={product.id} className={cn("csp-gn-start__check", locked && "is-locked")} title={locked ? (on ? "Keep at least one product" : `A mix covers up to ${MAX_PRODUCTS} products`) : undefined}>
                  <input type="checkbox" checked={on} disabled={locked || starting} onChange={() => toggle(product.id)} />
                  <span className="csp-gn-mix__name">{product.name}</span>
                  {on && <span className="csp-gn-mix__share">{plural(shareOf(product.id), "ad")}</span>}
                </label>
              );
            })}
          </div>
        </StartSection>
      )}

      <StartSection title="Output">
        <div className="csp-gn-ask__row">
          <StartField label="How many ads" note={includePortrait ? `${MAX_ADS_WITH_PORTRAIT} max with 9:16 versions` : `${MAX_ADS} max`}>
            <input type="number" className="csp-input csp-gn-ask__num" aria-label="How many ads" min={minAds} max={maxAds} value={typing ?? String(total)}
              onChange={(event) => setTyping(event.target.value)} onBlur={() => { setCount(total); setTyping(null); }} />
          </StartField>
          <StartField label="Size">
            <StartSelect label="Size" value={size} onChange={setSize} options={SIZES} />
          </StartField>
        </div>
        {size !== "9:16" && (
          <label className="csp-gn-start__check">
            <input type="checkbox" checked={withPortrait} onChange={(event) => setWithPortrait(event.target.checked)} />
            <span>Also make a 9:16 version of each{includePortrait ? ` (${total * 2} images in total)` : ""}</span>
          </label>
        )}
      </StartSection>

      <StartSection title="Look">
        <div className="csp-pills csp-gn-start__chips" role="radiogroup" aria-label="Visual style">
          {VISUAL_STYLES.map((item) => <button key={item.key} type="button" role="radio" aria-checked={visualStyle === item.key} title={item.hint} className={cn("csp-pill", visualStyle === item.key && "is-active")} onClick={() => setVisualStyle(item.key)}>{item.label}</button>)}
        </div>
        <p className="csp-hint">{VISUAL_STYLES.find((item) => item.key === visualStyle)?.hint}.</p>
      </StartSection>

      <StartSection title="Notes">
        <StartField label="Anything to steer it" optional text count={notes ? `${notes.length}/${NOTES_MAX}` : null}>
          <textarea rows={2} className="csp-textarea" maxLength={NOTES_MAX} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="An offer, a theme, a tone" />
        </StartField>
      </StartSection>
    </StartDialog>
  );
}

MixDialog.propTypes = {
  open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, brandId: PropTypes.string, currentProductId: PropTypes.string,
  products: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.string.isRequired, name: PropTypes.string })).isRequired,
  blocked: PropTypes.string, onRun: PropTypes.func.isRequired,
};
