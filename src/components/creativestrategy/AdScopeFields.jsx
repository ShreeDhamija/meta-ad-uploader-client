// Which of the account's ads belong to a product. Set when the product is
// created and applied on every run (reading ads from Meta, Insights, the audit,
// comments, strategy and the generators), so ads for another product on the
// same ad account, or ads below a spend floor, are never considered.
//
//   include   the ad name contains ANY of these phrases
//   exclude   the ad name contains NONE of these phrases
//   minSpend  the ad has spent at least this much in a 30-day window
import PropTypes from "prop-types";
import { useState } from "react";
import { Filter, Loader2, X } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePaperLook } from "./theme";
import { currencySymbol, useCurrency } from "./currency";
import "./paper/products.css";

// Same field look as the Analytics onboarding inputs.
const FIELD = "border border-gray-300 rounded-2xl bg-white text-sm shadow focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-60";

export const EMPTY_AD_SCOPE = { include: [], exclude: [], minSpend: "" };

/** A product row (or the scope the service returns) → form state. */
export function adScopeFromProduct(product) {
  return {
    include: Array.isArray(product?.adNameInclude) ? product.adNameInclude : Array.isArray(product?.include) ? product.include : [],
    exclude: Array.isArray(product?.adNameExclude) ? product.adNameExclude : Array.isArray(product?.exclude) ? product.exclude : [],
    minSpend: product?.minAdSpend ?? product?.minSpend ?? "",
  };
}

/** Form state → the request body (blank phrases dropped, spend as a number or null). */
export function adScopePayload(scope) {
  const phrases = (list) => [...new Set((list || []).map((phrase) => String(phrase).trim()).filter(Boolean))];
  const spend = parseFloat(scope?.minSpend);
  return { include: phrases(scope?.include), exclude: phrases(scope?.exclude), minSpend: Number.isFinite(spend) && spend > 0 ? spend : null };
}

export function adScopeIsEmpty(scope) {
  const payload = adScopePayload(scope);
  return !payload.include.length && !payload.exclude.length && payload.minSpend == null;
}

/** Short summary for a button or caption. `currency` is the account's (useCurrency()); "$" without it. */
export function describeAdScope(scope, currency) {
  const { include, exclude, minSpend } = adScopePayload(scope);
  const quote = (list) => list.map((phrase) => `"${phrase}"`).join(" or ");
  return [
    include.length ? `named ${quote(include)}` : "",
    exclude.length ? `not ${quote(exclude)}` : "",
    minSpend != null ? `${currencySymbol(currency)}${minSpend.toLocaleString()}+ spend` : "",
  ].filter(Boolean).join(" · ");
}

/** Type a phrase and press Enter (or comma) to add it; click a chip to remove it. */
function PhraseInput({ label, hint, placeholder, phrases, onChange, disabled }) {
  const [draft, setDraft] = useState("");
  const paper = usePaperLook();
  const add = (text) => {
    const next = text.split(",").map((phrase) => phrase.trim()).filter(Boolean)
      .filter((phrase) => !phrases.some((existing) => existing.toLowerCase() === phrase.toLowerCase()));
    if (next.length) onChange([...phrases, ...next].slice(0, 20));
    setDraft("");
  };
  return (
    <div className={paper ? "csp-field" : "space-y-1.5"}>
      <p className={paper ? "csp-label" : "text-sm font-medium text-gray-700"}>{label} <span className={paper ? "csp-pr-soft" : "text-xs font-normal text-gray-400"}>{hint}</span></p>
      {phrases.length > 0 && (
        <div className={paper ? "csp-pr-phrases" : "flex flex-wrap gap-1.5"}>
          {phrases.map((phrase) => (
            <button key={phrase} type="button" disabled={disabled} onClick={() => onChange(phrases.filter((item) => item !== phrase))}
              title="Remove" aria-label={paper ? `Remove ${phrase}` : undefined} className={paper ? "csp-pr-phrase" : "inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"}>
              {phrase}<X className={paper ? undefined : "h-3 w-3 text-blue-400"} />
            </button>
          ))}
        </div>
      )}
      <input value={draft} maxLength={100} disabled={disabled} placeholder={placeholder}
        onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } }}
        onBlur={() => { if (draft.trim()) add(draft); }}
        aria-label={paper ? label : undefined}
        className={paper ? "csp-input" : `block w-full px-3 py-2.5 placeholder:text-gray-400 ${FIELD}`} />
    </div>
  );
}
PhraseInput.propTypes = {
  label: PropTypes.string.isRequired, hint: PropTypes.string, placeholder: PropTypes.string,
  phrases: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired, disabled: PropTypes.bool,
};

export function AdScopeFields({ value, onChange, disabled = false }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const paper = usePaperLook();
  // The minimum is typed in the account's own currency.
  const currency = useCurrency();
  return (
    <div className={paper ? "csp-pr-scope" : "space-y-4"}>
      <PhraseInput label="Only include ads whose name contains" hint="(any of these)" placeholder="e.g. FC2"
        phrases={value.include} onChange={(include) => set({ include })} disabled={disabled} />
      <PhraseInput label="Leave out ads whose name contains" hint="(any of these)" placeholder="e.g. TEST"
        phrases={value.exclude} onChange={(exclude) => set({ exclude })} disabled={disabled} />
      <div className={paper ? "csp-field" : "space-y-1.5"}>
        <p className={paper ? "csp-label" : "text-sm font-medium text-gray-700"}>Minimum spend per ad <span className={paper ? "csp-pr-soft" : "text-xs font-normal text-gray-400"}>(30 days)</span></p>
        <div className={paper ? "csp-pr-affix has-prefix" : "relative w-40"}>
          <span className={paper ? "csp-pr-affix__mark" : "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400"}>{currencySymbol(currency)}</span>
          <input type="number" min="0" step="1" disabled={disabled} value={value.minSpend ?? ""} placeholder="No minimum"
            aria-label={paper ? "Minimum spend per ad" : undefined}
            onChange={(e) => set({ minSpend: e.target.value })} className={paper ? "csp-input" : `w-40 py-2.5 pl-7 pr-3 placeholder:text-gray-400 ${FIELD}`} />
        </div>
      </div>
    </div>
  );
}
AdScopeFields.propTypes = { value: PropTypes.object.isRequired, onChange: PropTypes.func.isRequired, disabled: PropTypes.bool };

/** Button + popover editor for an existing product's scope (Insights, product editor). */
export function AdScopeControl({ scope, busy = false, onSave, note }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_AD_SCOPE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const current = adScopeFromProduct(scope);
  const summary = describeAdScope(current, useCurrency());
  const paper = usePaperLook();
  const save = async (next) => {
    setSaving(true); setError(null);
    try { await onSave(adScopePayload(next)); setOpen(false); } catch (e) { setError(e.message); } finally { setSaving(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) { setDraft(current); setError(null); } }}>
        <PopoverTrigger asChild>
          <button type="button" disabled={busy} className="cs-monthly-filter-button">
            <Filter className="h-3.5 w-3.5" />
            {summary ? <>Ads <strong>{summary}</strong></> : "All ads in account"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className={paper ? "csp-scope csp-pr-pop is-scope" : "w-[340px] space-y-3 rounded-2xl bg-white"}>
          <div className={paper ? "csp-pr-pop__head" : "space-y-1"}>
            <p className={paper ? "csp-subhead" : "text-sm font-semibold text-neutral-800"}>This product&apos;s ads</p>
            <p className={paper ? "csp-hint" : "text-xs leading-relaxed text-neutral-500"}>
              If this ad account runs more than one product, say which ads are this product&apos;s. Insights, the audit, comments, strategy and the generators then only use those ads.
            </p>
          </div>
          <AdScopeFields value={draft} onChange={setDraft} disabled={saving} />
          <div className={paper ? "csp-pr-pop__actions" : "flex items-center gap-2"}>
            <button type="button" disabled={saving} onClick={() => save(draft)} className={paper ? "cs-primary-button !h-10 flex-1 !px-4" : "cs-primary-button !h-9 flex-1 !px-4"}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </button>
            {summary && (
              <button type="button" disabled={saving} onClick={() => save(EMPTY_AD_SCOPE)} className={paper ? "csp-btn is-raised" : "text-xs text-neutral-600 hover:text-neutral-900"}>
                Use all ads
              </button>
            )}
          </div>
          {error && <p className={paper ? "csp-hint csp-pr-error" : "text-xs text-red-600"} role={paper ? "alert" : undefined}>{error}</p>}
        </PopoverContent>
      </Popover>
      {note && <span className="text-[11px] text-neutral-500">{note}</span>}
    </div>
  );
}
AdScopeControl.propTypes = { scope: PropTypes.object, busy: PropTypes.bool, onSave: PropTypes.func.isRequired, note: PropTypes.string };
