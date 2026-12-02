// Account setup: what we ask once per ad account, with its first product.
//
//   • Optimization goal — CPA or ROAS, the conversion event for CPA, and an
//     optional target. Saved to the same ad-account settings Analytics uses
//     (lib/optimizationGoal.js), so the two never disagree.
//   • Brand facts — HIPAA mode and a free-text note, saved to the creative
//     service and passed to every strategy and copy prompt.
//
// AccountSetupFields is the form (used inside the first Add Product dialog);
// AccountSetupDialog is the "Edit account setup" popup on the Products page.
import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import { Loader2, Settings2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { creativeApi } from "@/lib/creativeApi";
import { EMPTY_GOAL, conversionEventName, fetchConversionEvents, loadOptimizationGoal, saveOptimizationGoal } from "@/lib/optimizationGoal";
import { useJobs } from "./JobsContext";
import { ErrorBanner } from "./ui";

const NOTES_MAX = 4000;
const EMPTY_SETUP = { ...EMPTY_GOAL, hipaaMode: false, brandNotes: "" };

/**
 * Form state for one brand. Loads the saved goal and the account's conversion
 * events while `active`; with no saved goal it starts from what most of the
 * account's ad sets optimize for (the same fallback the analysis uses).
 */
export function useAccountSetupForm(brand, active) {
  const [value, setValue] = useState(EMPTY_SETUP);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasSavedGoal, setHasSavedGoal] = useState(false);
  const brandId = brand?.id || null;
  const adAccountId = brand?.metaAdAccountId || null;
  const hipaaMode = Boolean(brand?.hipaaMode);
  const brandNotes = brand?.brandNotes || "";

  useEffect(() => {
    if (!active || !brandId) return undefined;
    let cancelled = false;
    setValue({ ...EMPTY_SETUP, hipaaMode, brandNotes });
    setEvents([]);
    setHasSavedGoal(false);
    if (!adAccountId) return undefined;
    setLoading(true);
    Promise.all([
      loadOptimizationGoal(adAccountId).catch(() => null),
      fetchConversionEvents(adAccountId).catch(() => ({ events: [], suggestedMode: null })),
    ]).then(([saved, account]) => {
      if (cancelled) return;
      setEvents(account.events);
      setHasSavedGoal(Boolean(saved));
      const mode = saved?.mode || account.suggestedMode || "roas";
      setValue((current) => ({
        ...current,
        ...(saved || EMPTY_GOAL),
        mode,
        conversionEvent: mode === "cpa" ? saved?.conversionEvent || account.events[0]?.event || null : null,
      }));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [active, brandId, adAccountId, hipaaMode, brandNotes]);

  /** Save the goal (through the main app's settings), then the brand facts. */
  const save = useCallback(async ({ reanalyze = false } = {}) => {
    if (!brandId) throw new Error("Select an account first");
    if (adAccountId) await saveOptimizationGoal(adAccountId, value);
    return creativeApi.saveClientSetup(brandId, { hipaaMode: value.hipaaMode, brandNotes: value.brandNotes, reanalyze });
  }, [adAccountId, brandId, value]);

  return { value, setValue, events, loading, hasSavedGoal, save, hasAdAccount: Boolean(adAccountId) };
}

export function AccountSetupFields({ form, disabled = false }) {
  const { value, setValue, events, loading, hasAdAccount } = form;
  const set = (patch) => setValue((current) => ({ ...current, ...patch }));
  const isCpa = value.mode === "cpa";
  const setMode = (mode) => set({ mode, conversionEvent: mode === "cpa" ? value.conversionEvent || events[0]?.event || null : null });
  // A saved event that is no longer among the account's ad-set events still shows.
  const eventOptions = isCpa && value.conversionEvent && !events.some((evt) => evt.event === value.conversionEvent)
    ? [{ event: value.conversionEvent, label: conversionEventName(value.conversionEvent) }, ...events]
    : events;

  return (
    <div className="space-y-4">
      {hasAdAccount && (
        <div className="space-y-2.5">
          <div>
            <p className="text-sm font-semibold text-neutral-800">What do you optimize for?</p>
            <p className="mt-0.5 text-xs leading-relaxed text-neutral-500">
              Decides how every ad is scored: cost per conversion (CPA) or return on ad spend (ROAS). Shared with Analytics.
            </p>
          </div>
          <div className="cs-weekly-switcher is-compact" role="group" aria-label="Optimization goal">
            {[["cpa", "CPA"], ["roas", "ROAS"]].map(([mode, label]) => (
              <button key={mode} type="button" disabled={disabled || loading} aria-pressed={value.mode === mode} onClick={() => setMode(mode)}
                className={`cs-weekly-switcher__item ${value.mode === mode ? "is-active" : ""}`}>
                {label}
              </button>
            ))}
            {loading && <Loader2 className="ml-2 h-4 w-4 animate-spin self-center text-neutral-400" />}
          </div>

          {isCpa && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-neutral-700">Conversion event</p>
              {eventOptions.length > 0 ? (
                <Select value={value.conversionEvent || ""} onValueChange={(event) => set({ conversionEvent: event })} disabled={disabled || loading}>
                  <SelectTrigger className="cs-modal-input w-full"><SelectValue placeholder="Choose the event you count as a conversion" /></SelectTrigger>
                  <SelectContent className="cs-select-content z-[70] max-h-64 bg-white">
                    {eventOptions.map((evt) => (
                      <SelectItem key={evt.event} value={evt.event}>
                        {evt.label}{evt.count > 0 ? ` · ${evt.count} ad set${evt.count === 1 ? "" : "s"}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-xs text-neutral-500">
                  {loading ? "Loading the events your ad sets optimize for…" : "No conversion events found on this account's ad sets yet. We'll use the event most of your ad sets optimize for."}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-neutral-700">Target {isCpa ? "CPA" : "ROAS"} <span className="font-normal text-neutral-400">(optional)</span></p>
            <div className="relative w-40">
              {isCpa && <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-neutral-400">$</span>}
              <input type="number" min="0" step={isCpa ? "1" : "0.1"} disabled={disabled}
                value={isCpa ? value.targetCPA : value.targetROAS}
                onChange={(e) => set(isCpa ? { targetCPA: e.target.value } : { targetROAS: e.target.value })}
                placeholder={isCpa ? "e.g. 30" : "e.g. 3.0"}
                className={`cs-modal-input w-40 ${isCpa ? "pl-8" : "pr-8"}`} />
              {!isCpa && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-neutral-400">x</span>}
            </div>
          </div>
        </div>
      )}

      <label className="flex items-start justify-between gap-4">
        <span>
          <span className="block text-sm font-semibold text-neutral-800">HIPAA / regulated health brand</span>
          <span className="mt-0.5 block text-xs leading-relaxed text-neutral-500">
            For telehealth and similar. Copy, scripts and briefs then avoid first-person patient stories, naming the viewer&apos;s condition, and guarantee claims.
          </span>
        </span>
        <Switch checked={value.hipaaMode} disabled={disabled} onCheckedChange={(checked) => set({ hipaaMode: checked })} className="mt-1 data-[state=checked]:bg-neutral-900 data-[state=unchecked]:bg-neutral-300" />
      </label>

      <div className="space-y-1.5">
        <p className="text-sm font-semibold text-neutral-800">Anything else we should know about the brand? <span className="font-normal text-neutral-400">(optional)</span></p>
        <textarea rows={3} maxLength={NOTES_MAX} disabled={disabled} value={value.brandNotes}
          onChange={(e) => set({ brandNotes: e.target.value })}
          placeholder="e.g. what a winning ad means for you, claims or offers to avoid, key dates, whether you can shoot new video or only edit"
          className="cs-brand-input" />
      </div>
    </div>
  );
}
AccountSetupFields.propTypes = { form: PropTypes.object.isRequired, disabled: PropTypes.bool };

/** One line describing a brand's saved goal, from the brand row the service returns. */
export function goalSummary(brand) {
  if (brand?.optimizationMode === "roas") return `ROAS${brand.targetRoas ? ` · target ${brand.targetRoas}x` : ""}`;
  if (brand?.optimizationMode === "cpa") {
    const event = conversionEventName(brand.goalConversionEvent);
    return `CPA${event ? ` · ${event}` : ""}${brand.targetCpa ? ` · target $${brand.targetCpa}` : ""}`;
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
      <DialogContent disableSlide overlayClassName="bg-black/45 backdrop-blur-[1px]"
        className="cs-modal data-[state=open]:duration-150 data-[state=closed]:duration-100 sm:rounded-[32px] max-h-[calc(100dvh-32px)] overflow-y-auto">
        <DialogHeader className="items-center text-center">
          <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"><Settings2 className="h-5 w-5" /></span>
          <DialogTitle className="text-2xl font-bold tracking-tight">Account setup</DialogTitle>
          <DialogDescription className="max-w-sm text-center text-sm text-neutral-500">
            Applies to every product in {brand?.name || "this account"}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-3 space-y-4">
          <AccountSetupFields form={form} disabled={saving} />
          <ErrorBanner message={error} />
          {note && <p className="cs-setup-tracker-note">{note}</p>}
          <DialogFooter>
            {note
              ? <button type="button" onClick={() => onOpenChange(false)} className="cs-primary-button cs-modal-submit w-full">Done</button>
              : <button type="submit" disabled={saving || form.loading} className="cs-primary-button cs-modal-submit w-full">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? "Saving…" : "Save account setup"}
                </button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
AccountSetupDialog.propTypes = { brand: PropTypes.object, open: PropTypes.bool.isRequired, onOpenChange: PropTypes.func.isRequired, onSaved: PropTypes.func };
