// The shell and small parts shared by the Generate tab's "Start new" popups
// (StartStaticDialog and StartBriefDialog). They look like the "Generate" popup
// (GenerateInputsDialog): the same overlay, the same modal, a heading that stays
// put, fields that scroll and the buttons pinned below.
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { creativeApi } from "@/lib/creativeApi";
import { cn } from "@/lib/utils";
import { ChevronDown, Info, Loader2, Sparkles, X } from "../icons";
import RunModelControls from "../RunModelControls";
import "../paper/generate.css";

/**
 * `top` stays above the scrolling fields (the statics tab switcher). `reason`, when set, says in
 * plain words why Generate is off; `error` is what the last try came back with.
 */
export function StartDialog({ open, onClose, title, top = null, children, reason = null, error = null, submitLabel, submitting = false, onSubmit }) {
  const contentRef = useRef(null);
  // Stays open while a run is starting, so what the server answers (an error included) is still seen here.
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next && !submitting) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" />
        {/* The same layer as the overlay, so the pickers opened from inside land on top of it. */}
        <DialogPrimitive.Content ref={contentRef} className={cn("cs-comp-addmodal csp-scope csp-gn-ask is-inputs is-start", top && "has-top")} style={{ zIndex: 50 }} aria-describedby={undefined}
          onOpenAutoFocus={(event) => { event.preventDefault(); contentRef.current?.focus(); }}>
          <header className="csp-gn-ask__head">
            <DialogPrimitive.Title className={undefined}>{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="csp-icon-btn" aria-label="Close" disabled={submitting}><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          {top}
          <div className="csp-gn-start__body">
            <ScrollArea className="csp-gn-ask__scroll" viewportClassName="csp-gn-ask__view">
              <div className="csp-gn-ask__fields">{children}</div>
            </ScrollArea>
            <div className="csp-dialog__actions csp-gn-ask__actions">
              {error ? <span className="csp-hint csp-gn-ask__wait csp-gn-error" role="alert">{error}</span>
                : reason && !submitting && <span className="csp-hint csp-gn-ask__wait csp-gn-warn" role="status">{reason}</span>}
              <button type="button" className="csp-btn is-quiet" onClick={onClose} disabled={submitting}>Cancel</button>
              <button type="button" className="cs-primary-button" disabled={Boolean(reason) || submitting} onClick={onSubmit}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{submitting ? "Starting…" : submitLabel}
              </button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
StartDialog.propTypes = {
  open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, title: PropTypes.string.isRequired, top: PropTypes.node, children: PropTypes.node,
  reason: PropTypes.string, error: PropTypes.string, submitLabel: PropTypes.string.isRequired, submitting: PropTypes.bool, onSubmit: PropTypes.func.isRequired,
};

/** A group of related choices under a short title. */
export function StartSection({ title, children }) {
  return (
    <section className="csp-gn-start__sec">
      <h3 className="csp-gn-start__title">{title}</h3>
      {children}
    </section>
  );
}
StartSection.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node };

/** A labelled field. `text`: it holds a typed input, so the label focuses it. `optional` marks it so; `note` is a quiet remark after the label ("8 max"); `count` is how much of a text box is used. */
export function StartField({ label, text = false, optional = false, note = null, count = null, hint = null, warn = false, children }) {
  const Tag = text ? "label" : "div";
  return (
    <Tag className="csp-field">
      <span className="csp-gn-ask__labelrow">
        <span className="csp-label">{label}{optional && <> <span className="csp-gn-ask__opt">(optional)</span></>}{note && <> <span className="csp-gn-ask__opt">({note})</span></>}</span>
        {count && <span className="csp-hint csp-gn-ask__count">{count}</span>}
      </span>
      {children}
      {hint && <span className={cn("csp-hint", warn && "csp-gn-warn")}>{hint}</span>}
    </Tag>
  );
}
StartField.propTypes = { label: PropTypes.string.isRequired, text: PropTypes.bool, optional: PropTypes.bool, note: PropTypes.string, count: PropTypes.string, hint: PropTypes.node, warn: PropTypes.bool, children: PropTypes.node };

/** A small "i" beside a label; hovering or focusing it shows `text` in a white popup. `label` names the button for screen readers. */
export function InfoTip({ label, text }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className="csp-gn-info" aria-label={label}><Info aria-hidden="true" /></button>
        </TooltipTrigger>
        <TooltipContent side="top" className="z-[60] max-w-[280px] rounded-xl border border-black/5 bg-white px-3 py-2 text-[12.5px] font-normal leading-snug text-neutral-700 shadow-[0_8px_28px_rgba(38,33,28,0.16)]">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
InfoTip.propTypes = { label: PropTypes.string.isRequired, text: PropTypes.string.isRequired };

/** The app's own dropdown. Options carrying a `group` are listed under headed groups, in first-seen order. */
export function StartSelect({ label, value, onChange, options, disabled = false }) {
  const groups = [];
  for (const option of options) {
    const last = groups[groups.length - 1];
    if (last && last.label === (option.group || null)) last.options.push(option);
    else groups.push({ label: option.group || null, options: [option] });
  }
  const item = (option) => <SelectItem key={option.key} value={option.key}>{option.label}</SelectItem>;
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="csp-pick" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent className="cs-select-content bg-white">
        {groups.map((group, index) => group.label ? (
          <SelectGroup key={`${group.label}-${index}`}>
            <SelectLabel className="cs-select-group-label">{group.label}</SelectLabel>
            {group.options.map(item)}
          </SelectGroup>
        ) : group.options.map(item))}
      </SelectContent>
    </Select>
  );
}
StartSelect.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, options: PropTypes.array.isRequired, disabled: PropTypes.bool };

/** How many to make: a whole number kept between `min` and `max`. It looks like the dropdowns it sits beside. */
export function StartNumber({ label, value, min, max, onChange }) {
  return <input type="number" className="csp-input csp-gn-ask__num" aria-label={label} min={min} max={max} value={value} onChange={(event) => onChange(Math.max(min, Math.min(max, Math.round(Number(event.target.value)) || min)))} />;
}
StartNumber.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.number.isRequired, min: PropTypes.number.isRequired, max: PropTypes.number.isRequired, onChange: PropTypes.func.isRequired };

/** The rarely used options, closed until asked for. The run's model choices always sit at the end. */
export function StartAdvanced({ models, operations, disabled = false, children }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="csp-gn-start__sec">
      <button type="button" className={cn("csp-gn-start__more", open && "is-open")} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <ChevronDown aria-hidden="true" />Advanced
      </button>
      {open && <>
        {children}
        <div className="csp-models csp-gn-models"><RunModelControls models={models} operations={operations} disabled={disabled} /></div>
      </>}
    </section>
  );
}
StartAdvanced.propTypes = { models: PropTypes.object.isRequired, operations: PropTypes.arrayOf(PropTypes.string).isRequired, disabled: PropTypes.bool, children: PropTypes.node };

/**
 * A product's persona names from Research: null while they load, [] when there are none.
 * `enabled` holds the request back (until a popup first opens).
 */
export function useProductPersonas(productId, enabled = true) {
  const [found, setFound] = useState({ productId: null, names: [] });
  const known = found.productId === productId;
  useEffect(() => {
    if (!enabled || !productId || known) return undefined;
    let live = true;
    creativeApi.getResearch(productId)
      .then((response) => {
        const list = response.intel?.personas?.personas || (Array.isArray(response.intel?.personas) ? response.intel.personas : []);
        if (live) setFound({ productId, names: list.map((item) => item.name || item.label).filter(Boolean) });
      })
      .catch(() => { if (live) setFound({ productId, names: [] }); });
    return () => { live = false; };
  }, [productId, enabled, known]);
  return known ? found.names : null;
}
