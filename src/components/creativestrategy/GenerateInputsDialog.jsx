// Asked before a brief or script is written from an ad (a top ad in Insights,
// a tracked brand's ad in Inspiration): who it is for, and anything the writer
// should know. Both are optional and go to the same places the Generate tab's
// Persona and Direction fields do. The source ad stays the reference; the
// persona decides who the new version speaks to, and the notes steer it.
// Statics from a tracked brand's ad ask too (`isStatic`): the notes steer the
// copy and details, and change the layout only when they ask to. Statics from
// your own ad skip this.
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Loader2, Sparkles, X } from "./icons";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { creativeApi } from "@/lib/creativeApi";
import { usePaperTheme } from "./theme";
import "./paper/generate.css";

const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/**
 * `request` opens the popup: { title, sourcePersona? }. `sourcePersona` is the
 * persona saved on the source ad (your own ads only); it is preselected when
 * it is one of the product's personas; `isStatic` words it for a static ad. onConfirm gets { persona, notes }, each
 * undefined when left empty.
 */
export default function GenerateInputsDialog({ request, productId, onClose, onConfirm }) {
  // Opened from the ad panel and from Inspiration, so it follows the look, not the tab.
  const paper = usePaperTheme();
  const noteClass = paper ? "csp-hint" : "cs-comp-note";
  const [personas, setPersonas] = useState(null); // null while loading
  const [persona, setPersona] = useState("");
  const [notes, setNotes] = useState("");
  const open = Boolean(request);
  const sourcePersona = request?.sourcePersona || "";
  const isStatic = Boolean(request?.isStatic);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setPersonas(null); setPersona(""); setNotes("");
    creativeApi.getResearch(productId)
      .then((response) => {
        const found = response.intel?.personas?.personas || (Array.isArray(response.intel?.personas) ? response.intel.personas : []);
        const names = found.map((item) => item.name || item.label).filter(Boolean);
        if (!live) return;
        setPersonas(names);
        setPersona(names.find((name) => same(name, sourcePersona)) || "");
      })
      .catch(() => { if (live) setPersonas([]); });
    return () => { live = false; };
  }, [open, productId, sourcePersona]);

  const fromAd = persona && same(persona, sourcePersona);
  const submit = (event) => {
    event.preventDefault();
    onConfirm({ persona: persona || undefined, notes: notes.trim() || undefined });
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        {/* Above the ad drawer (z 51) it is opened from. */}
        <DialogPrimitive.Overlay className="cs-ad-drawer-overlay" style={{ zIndex: 60 }} />
        <DialogPrimitive.Content className={paper ? "cs-comp-addmodal csp-scope csp-gn-ask" : "cs-comp-addmodal"} style={{ zIndex: 61 }} aria-describedby={undefined}>
          <header className={paper ? "csp-gn-ask__head" : "cs-comp-addmodal__head"}>
            <div className="min-w-0">
              <DialogPrimitive.Title className={paper ? undefined : "cs-ad-drawer__title"}>{request?.title || "Generate from this ad"}</DialogPrimitive.Title>
              <p className={paper ? "csp-hint" : "cs-comp-note mt-1"}>{isStatic ? "Both are optional. The static keeps this ad's layout and concept, in your brand's style, unless your notes ask for a different layout." : "Both are optional. The ad stays the reference either way."}</p>
            </div>
            <DialogPrimitive.Close className={paper ? "csp-icon-btn" : "cs-ad-drawer__close"} aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
          </header>
          <form onSubmit={submit} className={paper ? undefined : "grid gap-3"}>
            <label className={paper ? "csp-field" : "cs-gen-inputs__field"}>
              <span className={paper ? "csp-label" : undefined}>Persona</span>
              {personas === null ? (
                <span className={`${noteClass} flex items-center gap-1.5`}><Loader2 className="h-3 w-3 animate-spin" />Loading personas…</span>
              ) : (
                <select className={paper ? "csp-input" : "cs-gen-inputs__select"} value={persona} onChange={(event) => setPersona(event.target.value)}>
                  <option value="">Auto (the writer picks)</option>
                  {personas.map((name) => <option key={name} value={name}>{name}{same(name, sourcePersona) ? " (this ad's persona)" : ""}</option>)}
                </select>
              )}
              <span className={noteClass}>
                {personas?.length === 0 ? "No personas yet for this product. Run Research to pick one here."
                  : fromAd ? "Taken from this ad. Pick another to test the same idea on someone else."
                    : persona ? `The ${isStatic ? "static's copy" : "brief"} will be written for this persona only.`
                      : "Leave on Auto and the writer chooses from this product's personas."}
              </span>
            </label>
            <label className={paper ? "csp-field" : "cs-gen-inputs__field"}>
              <span className={paper ? "csp-label" : undefined}>Notes</span>
              <textarea autoFocus rows={4} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} className={paper ? "csp-textarea" : "cs-generate-textarea w-full"}
                placeholder={isStatic ? "e.g. mention the bundle offer, show a woman in her 40s, keep the headline short" : "Anything the writer should know: what to keep, what to change, an offer to mention…"} />
            </label>
            <div className={paper ? "csp-dialog__actions" : "cs-gen-inputs__actions"}>
              <button type="button" className={paper ? "csp-btn is-quiet" : "cs-weekly-static-button"} onClick={onClose}>Cancel</button>
              <button type="submit" className="cs-primary-button" disabled={personas === null}><Sparkles className="h-4 w-4" />Generate</button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
GenerateInputsDialog.propTypes = {
  request: PropTypes.shape({ title: PropTypes.string, sourcePersona: PropTypes.string, isStatic: PropTypes.bool }),
  productId: PropTypes.string, onClose: PropTypes.func.isRequired, onConfirm: PropTypes.func.isRequired,
};
