// Account setup: what we ask once per ad account, with its first product.
//
//   • Optimization goal — CPA or ROAS, the conversion event for CPA, and an
//     optional target. Saved to the same ad-account settings Analytics uses
//     (lib/optimizationGoal.js), so the two never disagree.
//   • Brand facts — brand type, HIPAA mode and a free-text note, saved to the
//     creative service. HIPAA mode and the note reach every strategy and copy
//     prompt; brand type decides which formats and hook styles are suggested.
//
// AccountSetupFields is the form (used inside the first Add Product dialog);
// AccountSetupDialog is the "Edit account setup" popup on the Products page.
import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, Loader2 } from "./icons";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { creativeApi } from "@/lib/creativeApi";
import { EMPTY_GOAL, conversionEventName, fetchConversionEvents, loadOptimizationGoal, saveOptimizationGoal } from "@/lib/optimizationGoal";
import { useJobs } from "./JobsContext";
import { ErrorBanner, ModalScroll } from "./ui";
import { currencyOfBrand, currencySymbol, useCurrency } from "./currency";
import "./paper/products.css";

const NOTES_MAX = 4000;
const EMPTY_SETUP = { ...EMPTY_GOAL, brandType: "", hipaaMode: false, brandNotes: "" };

// Same keys as the creative service's BRAND_TYPES (shared/creative-vocab.ts).
const BRAND_TYPES = [
  { key: "supplements", label: "Supplements/consumables" },
  { key: "beauty", label: "Beauty and personal care" },
  { key: "fashion", label: "Fashion, apparel and jewellery" },
  { key: "home_garden", label: "Home and garden" },
  { key: "food_beverage", label: "Food and beverage" },
  { key: "tech", label: "Tech and electronics" },
  { key: "pets", label: "Pets" },
  { key: "sports_outdoor", label: "Sports, fitness and outdoor" },
  { key: "kids_toys", label: "Kids, toys and gifts" },
  { key: "regulated_health", label: "Telehealth and regulated health" },
  { key: "finance", label: "Finance and insurance" },
  { key: "saas_b2b", label: "SaaS and B2B" },
  { key: "apps_games", label: "Apps and games" },
  { key: "local_services", label: "Local services (trades, salons, restaurants)" },
  { key: "education", label: "Education, courses and coaching" },
  { key: "real_estate", label: "Real estate" },
  { key: "travel", label: "Travel and hospitality" },
  { key: "luxury", label: "High-ticket and luxury" },
  { key: "other", label: "Other" },
];
// Keys stored before the list was split read as the type they most likely meant.
const RENAMED_BRAND_TYPES = { apparel_home: "fashion", regulated: "regulated_health" };
const brandTypeOf = (category) => { const key = RENAMED_BRAND_TYPES[category] || category; return BRAND_TYPES.some((t) => t.key === key) ? key : ""; };

/** The goal the service already copied onto the brand row, as form state. */
function goalOfBrand(mode, event, targetCpa, targetRoas) {
  if (mode !== "cpa" && mode !== "roas") return EMPTY_GOAL;
  return {
    mode,
    conversionEvent: mode === "cpa" ? event || null : null,
    targetCPA: targetCpa != null ? String(targetCpa) : "",
    targetROAS: targetRoas != null ? String(targetRoas) : "",
  };
}

/**
 * Form state for one brand. While `active` it loads the goal already saved for
 * the ad account (Analytics writes the same settings), so a configured account
 * opens on its own choice; an account with no goal starts on ROAS. The
 * account's conversion events are only fetched once CPA is chosen.
 */
export function useAccountSetupForm(brand, active) {
  const [value, setValue] = useState(EMPTY_SETUP);
  const [events, setEvents] = useState(null); // null = not fetched yet
  const [eventsLoading, setEventsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasSavedGoal, setHasSavedGoal] = useState(false);
  const brandId = brand?.id || null;
  const adAccountId = brand?.metaAdAccountId || null;
  const hipaaMode = Boolean(brand?.hipaaMode);
  const brandType = brandTypeOf(brand?.category);
  const brandNotes = brand?.brandNotes || "";
  const brandMode = brand?.optimizationMode || null;
  const brandEvent = brand?.goalConversionEvent || null;
  const brandTargetCpa = brand?.targetCpa ?? null;
  const brandTargetRoas = brand?.targetRoas ?? null;

  useEffect(() => {
    if (!active || !brandId) return undefined;
    let cancelled = false;
    setValue({ ...EMPTY_SETUP, ...goalOfBrand(brandMode, brandEvent, brandTargetCpa, brandTargetRoas), brandType, hipaaMode, brandNotes });
    setEvents(null);
    setHasSavedGoal(Boolean(brandMode));
    if (!adAccountId) return undefined;
    setLoading(true);
    loadOptimizationGoal(adAccountId).catch(() => null).then((saved) => {
      if (cancelled || !saved) return;
      setHasSavedGoal(true);
      setValue((current) => ({ ...current, ...saved }));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [active, brandId, adAccountId, brandType, hipaaMode, brandNotes, brandMode, brandEvent, brandTargetCpa, brandTargetRoas]);

  // The events the account's ad sets optimize for: needed for CPA only.
  const wantsEvents = active && Boolean(adAccountId) && value.mode === "cpa" && events === null;
  useEffect(() => {
    if (!wantsEvents) return undefined;
    let cancelled = false;
    setEventsLoading(true);
    fetchConversionEvents(adAccountId).catch(() => ({ events: [] })).then((account) => {
      if (cancelled) return;
      setEventsLoading(false);
      setEvents(account.events);
      setValue((current) => (current.mode === "cpa" && !current.conversionEvent && account.events[0]
        ? { ...current, conversionEvent: account.events[0].event } : current));
    });
    return () => { cancelled = true; setEventsLoading(false); };
  }, [wantsEvents, adAccountId]);

  /** Save the goal (through the main app's settings), then the brand facts. */
  const save = useCallback(async ({ reanalyze = false } = {}) => {
    if (!brandId) throw new Error("Select an account first");
    if (adAccountId) await saveOptimizationGoal(adAccountId, value);
    return creativeApi.saveClientSetup(brandId, { brandType: value.brandType || null, hipaaMode: value.hipaaMode, brandNotes: value.brandNotes, reanalyze });
  }, [adAccountId, brandId, value]);

  return { value, setValue, events: events || [], eventsLoading, loading, hasSavedGoal, save, hasAdAccount: Boolean(adAccountId) };
}

const BRAND_TYPE_HINT = "Decides which ad formats and hook styles we suggest as untried. It never changes how your ads are tagged.";

/**
 * The brand type, as a dropdown with a search box (the same one as the
 * account picker in Add Product). On the first screen of Add Product (an
 * account's first product), and in "Edit account setup".
 */
/**
 * The option list of a searchable dropdown (brand type, account): a ScrollArea
 * in place of the list's own scrolling. Spread `comboScrollProps` on the
 * PopoverContent: these menus open from inside a popup, which otherwise
 * swallows the wheel (the menu is drawn outside the popup's own box).
 */
export const comboScrollProps = { onWheel: (event) => event.stopPropagation(), onTouchMove: (event) => event.stopPropagation() };
export function ComboList({ className = "", empty, children }) {
  return (
    <CommandList className={`${className} !max-h-none !overflow-visible`}>
      <CommandEmpty>{empty}</CommandEmpty>
      <ScrollArea className="cs-scroll-block" viewportClassName="max-h-[264px]">{children}</ScrollArea>
    </CommandList>
  );
}
ComboList.propTypes = { className: PropTypes.string, empty: PropTypes.node, children: PropTypes.node };

export function BrandTypeField({ form, disabled = false }) {
  const { value, setValue } = form;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const visible = BRAND_TYPES.filter((t) => t.label.toLowerCase().includes(wanted));
  const label = BRAND_TYPES.find((t) => t.key === value.brandType)?.label || "";
  const pick = (key) => { setValue((current) => ({ ...current, brandType: key })); setOpen(false); setQuery(""); };
  const onOpenChange = (next) => { setOpen(next); if (!next) setQuery(""); };
  const picker = (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-expanded={open} aria-labelledby="cs-brand-type-label" disabled={disabled} className="csp-input csp-pr-combo">
          <span className={label ? "" : "is-placeholder"}>{label || "Choose a brand type"}</span><ChevronDown aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" {...comboScrollProps} className="csp-scope csp-pr-pop is-menu z-[60] w-[var(--radix-popover-trigger-width)]">
        <Command shouldFilter={false} className="csp-pr-command">
          <CommandInput wrapperClassName="csp-pr-command__search" placeholder="Search brand types…" value={query} onValueChange={setQuery} />
          <ComboList className="csp-pr-command__list" empty={<>No brand type matches. Try &ldquo;Other&rdquo;.</>}>
            {visible.map((t) => (
              <CommandItem key={t.key} value={t.key} onSelect={() => pick(t.key)} className="csp-pr-command__item">
                <span className="min-w-0 flex-1 truncate">{t.label}</span>{value.brandType === t.key && <Check aria-hidden="true" />}
              </CommandItem>
            ))}
          </ComboList>
        </Command>
      </PopoverContent>
    </Popover>
  );
  return (
    <div className="csp-field">
      <span className="csp-label" id="cs-brand-type-label">Brand type</span>
      <span className="csp-hint">{BRAND_TYPE_HINT}</span>
      {picker}
    </div>
  );
}
BrandTypeField.propTypes = { form: PropTypes.object.isRequired, disabled: PropTypes.bool };

// Laid out like the Analytics onboarding card, which edits the same goal.
// `hideBrandType`: Add Product asks the brand type on its first screen instead.
// HIPAA mode is asked here and nowhere else, whatever the brand type.
export function AccountSetupFields({ form, disabled = false, hideBrandType = false }) {
  const { value, setValue, events, eventsLoading, loading, hasSavedGoal, hasAdAccount } = form;
  const set = (patch) => setValue((current) => ({ ...current, ...patch }));
  const isCpa = value.mode === "cpa";
  // The target CPA is typed in the account's own currency.
  const symbol = currencySymbol(useCurrency());
  const setMode = (mode) => set({ mode, conversionEvent: mode === "cpa" ? value.conversionEvent || events[0]?.event || null : null });
  // A saved event that is no longer among the account's ad-set events still shows.
  const eventOptions = isCpa && value.conversionEvent && !events.some((evt) => evt.event === value.conversionEvent)
    ? [{ event: value.conversionEvent, label: conversionEventName(value.conversionEvent) }, ...events]
    : events;
  const focusHint = `${isCpa ? "Scores every ad on cost per conversion." : "Scores every ad on return on ad spend."}${hasSavedGoal ? " Loaded from this account's saved settings." : " Shared with Analytics."}`;
  const notesPlaceholder = "e.g. A daily greens powder for busy professionals who want steady energy without coffee.";
  const targetInput = (className) => (
    <input type="number" min="0" step={isCpa ? "1" : "0.1"} disabled={disabled}
      value={isCpa ? value.targetCPA : value.targetROAS}
      onChange={(e) => set(isCpa ? { targetCPA: e.target.value } : { targetROAS: e.target.value })}
      placeholder={isCpa ? "e.g. 30" : "e.g. 3.0"}
      aria-label={`Target ${isCpa ? "CPA" : "ROAS"}`}
      className={className} />
  );

  // Paper look: one calm group per question, the goal as a two-way choice.
  return (
    <div className="csp-pr-setup">
      {hasAdAccount && (
        <section className="csp-pr-group">
          <div className="csp-pr-group__row">
            <div className="min-w-0">
              <p className="csp-label" id="cs-pr-focus-label">Optimization focus</p>
              <p className="csp-hint">{focusHint}</p>
            </div>
            <div className="csp-pr-seg" role="group" aria-labelledby="cs-pr-focus-label">
              {loading && <Loader2 className="csp-pr-spin animate-spin" aria-label="Loading saved goal" />}
              <button type="button" disabled={disabled || loading} aria-pressed={!isCpa} onClick={() => setMode("roas")} className={`csp-pr-seg__item ${isCpa ? "" : "is-active"}`}>ROAS</button>
              <button type="button" disabled={disabled || loading} aria-pressed={isCpa} onClick={() => setMode("cpa")} className={`csp-pr-seg__item ${isCpa ? "is-active" : ""}`}>CPA</button>
            </div>
          </div>

          {isCpa && (
            <div className="csp-field">
              <p className="csp-label">Conversion event</p>
              {eventsLoading ? (
                <p className="csp-hint csp-pr-inline"><Loader2 className="csp-pr-spin animate-spin" aria-hidden="true" />Loading events from ad sets…</p>
              ) : eventOptions.length > 0 ? (
                <ScrollArea className="csp-pr-events" viewportClassName="max-h-[196px]">
                  <div>
                    {eventOptions.map((evt) => {
                      const selected = value.conversionEvent === evt.event;
                      const adSets = evt.activeAdsets ?? evt.count ?? 0;
                      return (
                        <button key={evt.event} type="button" disabled={disabled} aria-pressed={selected} onClick={() => set({ conversionEvent: evt.event })}
                          className={`csp-pr-event ${selected ? "is-active" : ""}`}>
                          <span>
                            <strong>{evt.label}</strong>
                            {adSets > 0 && <small>{adSets} ad set{adSets === 1 ? "" : "s"}</small>}
                          </span>
                          {selected && <Check aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </ScrollArea>
              ) : (
                <p className="csp-hint">No conversion events found. We&apos;ll use the event most of your ad sets optimize for.</p>
              )}
            </div>
          )}

          <div className="csp-field">
            <p className="csp-label">Target {isCpa ? "CPA" : "ROAS"} <span className="csp-pr-soft">(optional)</span></p>
            <p className="csp-hint">Sets the benchmark your ads are judged against.</p>
            <div className={`csp-pr-affix ${isCpa ? "has-prefix" : "has-suffix"}`}>
              {isCpa && <span className="csp-pr-affix__mark">{symbol}</span>}
              {targetInput("csp-input")}
              {!isCpa && <span className="csp-pr-affix__mark is-end">x</span>}
            </div>
          </div>
        </section>
      )}

      {!hideBrandType && <section className="csp-pr-group"><BrandTypeField form={form} disabled={disabled} /></section>}

      <HipaaField form={form} disabled={disabled} />

      <label className="csp-pr-group csp-field">
        <span className="csp-label">Provide 1 or 2 short sentences describing the product/brand <span className="csp-pr-soft">(optional)</span></span>
        <textarea rows={3} maxLength={NOTES_MAX} disabled={disabled} value={value.brandNotes}
          onChange={(e) => set({ brandNotes: e.target.value })}
          placeholder={notesPlaceholder}
          className="csp-textarea" />
      </label>
    </div>
  );
}
AccountSetupFields.propTypes = { form: PropTypes.object.isRequired, disabled: PropTypes.bool, hideBrandType: PropTypes.bool };

/**
 * The HIPAA mode switch, in the account setup (Add Product's setup screen and "Edit account setup").
 */
export function HipaaField({ form, disabled = false }) {
  const { value, setValue } = form;
  const setHipaa = (checked) => setValue((current) => ({ ...current, hipaaMode: checked }));
  const hint = <>For telehealth and similar. Video scripts and UGC briefs follow full telehealth ad rules: no &ldquo;I&rdquo; or &ldquo;my&rdquo; (a UGC creator may say &ldquo;I&rdquo; only about booking and the visit), never name or hint at the viewer&apos;s condition, and no promises of results, approval or same-day care. Other copy avoids first-person patient stories, naming the viewer&apos;s condition and guarantee claims.</>;
  // A nudge only: HIPAA mode is never switched on for them.
  const nudge = value.brandType === "regulated_health" && !value.hipaaMode
    ? "Health brand? Turn on HIPAA mode so copy follows telehealth ad rules."
    : "";
  return (
    <label className="csp-pr-group csp-pr-group__row">
      <span className="min-w-0">
        <span className="csp-label">HIPAA / regulated health brand</span>
        <span className="csp-hint">{hint}</span>
        {nudge && <span className="csp-hint" style={{ color: "var(--csp-warn-ink)" }}>{nudge}</span>}
      </span>
      <Switch checked={value.hipaaMode} disabled={disabled} onCheckedChange={setHipaa} className="csp-pr-switch shrink-0" />
    </label>
  );
}
HipaaField.propTypes = { form: PropTypes.object.isRequired, disabled: PropTypes.bool };

/** One line describing a brand's saved goal, from the brand row the service returns. */
export function goalSummary(brand) {
  if (brand?.optimizationMode === "roas") return `ROAS${brand.targetRoas ? ` · target ${brand.targetRoas}x` : ""}`;
  if (brand?.optimizationMode === "cpa") {
    const event = conversionEventName(brand.goalConversionEvent);
    return `CPA${event ? ` · ${event}` : ""}${brand.targetCpa ? ` · target ${currencySymbol(currencyOfBrand(brand))}${brand.targetCpa}` : ""}`;
  }
  return null;
}

/** "Edit account setup": the same fields, for every product of the account. */
export function AccountSetupDialog({ brand, open, onOpenChange, onSaved }) {
  const form = useAccountSetupForm(brand, open);
  const { track } = useJobs();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  useEffect(() => { if (open) { setError(null); setNote(null); } }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      // A changed metric or conversion event re-reads every product's ads, since
      // the stored per-ad numbers were computed on the old one.
      const result = await form.save({ reanalyze: true });
      if (result.reanalysisJobId) {
        track(result.reanalysisJobId, { kind: "analyze_ads", brandId: brand.id, productId: result.reanalysisProductId });
        window.dispatchEvent(new CustomEvent("cs-jobs-attention"));
      }
      await onSaved?.(result);
      if (result.goalError) setError(`Saved, but the optimization goal could not be confirmed: ${result.goalError}`);
      else if (result.reanalysisJobId) setNote("Saved. Your ads are being re-read with the new goal; follow it in the job tracker at the top right.");
      else onOpenChange(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent disableSlide overlayClassName="bg-black/40"
        className="csp-scope csp-dialog is-scroll csp-pr-dialog">
        <ModalScroll>
        <DialogHeader className="csp-pr-dialog__head">
          <DialogTitle>Account setup</DialogTitle>
          <DialogDescription>Applies to every product in {brand?.name || "this account"}.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="csp-pr-form">
          <AccountSetupFields form={form} disabled={saving} />
          <ErrorBanner message={error} />
          {note && <p className="csp-pr-note">{note}</p>}
          <DialogFooter>
            {note
              ? <button type="button" onClick={() => onOpenChange(false)} className="cs-primary-button cs-modal-submit w-full">Done</button>
              : <button type="submit" disabled={saving || form.loading} className="cs-primary-button cs-modal-submit w-full">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? "Saving…" : "Save account setup"}
                </button>}
          </DialogFooter>
        </form>
        </ModalScroll>
      </DialogContent>
    </Dialog>
  );
}
AccountSetupDialog.propTypes = { brand: PropTypes.object, open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, onSaved: PropTypes.func };
